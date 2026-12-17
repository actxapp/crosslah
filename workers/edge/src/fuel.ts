// Malaysian pump prices, weekly (Ministry of Finance via data.gov.my, CC BY 4.0). RM per litre.
export type Fuel = { date: string; ron95: number; ron97: number; diesel: number };

const price = (x: unknown) => typeof x === 'number' && x > 0.5 && x < 20;

/** The newest "level" row of the fuelprice catalogue, or null when it does not look like real prices. */
export function fuelRow(rows: unknown): Fuel | null {
  const r = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
  if (!r || r.series_type !== 'level' || typeof r.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return null;
  if (!price(r.ron95) || !price(r.ron97) || !price(r.diesel)) return null;
  return { date: r.date, ron95: r.ron95 as number, ron97: r.ron97 as number, diesel: r.diesel as number };
}
