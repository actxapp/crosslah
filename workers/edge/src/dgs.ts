// data.gov.sg requests. Rate limits (per 10 s, real-time APIs): 6 without a key, 12 with a dev key, 30 with a
// production key; over the limit gives 429 (https://guide.data.gov.sg/developer-guide/api-overview/api-rate-limits).
// Keys expire: a rejected key falls back to a keyless call so the app keeps working until the key is renewed.

/** GET with our API key (x-api-key) when set; on 401/403 retry once without it. */
export async function dgsFetch(url: string, key: string | undefined, f: typeof fetch = fetch): Promise<Response> {
  if (!key) return f(url);
  const res = await f(url, { headers: { 'x-api-key': key } });
  if (res.status !== 401 && res.status !== 403) return res;
  console.error(`data.gov.sg rejected the API key (${res.status}); renew DATA_GOV_SG_KEY. Using keyless access.`);
  return f(url);
}

/** Which of the 11 past 5-minute camera frames to refill in the run at minute `m`: a third per run (≤ 4 requests),
 *  so a cold start never bursts past the keyless limit. */
export const backfillSlots = (m: number) => Array.from({ length: 11 }, (_, k) => k).filter((k) => k % 3 === m % 3);
