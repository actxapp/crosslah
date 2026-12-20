import { describe, expect, it } from 'vitest';
import { jamChecks } from './jamcheck';

// 20 Dec 2026, 1 am: LTA still lists a 14:53 heavy-traffic report at Woodlands; cameras clear; the Second Link
// bridge crawling on LTA's speed bands
const now = Date.parse('2026-12-19T17:00:00Z');
const t = '2026-12-20T00:56:00+08:00';
const snapshot = { road: { bke_woodlands: [9, 9, 1797699300] as [number, number, number] }, incidents: [{ type: 'Heavy Traffic', crossing: 'causeway', message: "(19/12)14:53 Heavy Traffic on BKE (towards W'lands) at Woodlands Checkpoint Exit." }] };
const advisories = { notices: [], bridges: { at: '2026-12-19T16:58:00Z', second_link_sg_to_jb: 0.65, causeway_sg_to_jb: 0 } };
const cameras = {
  queues: { causeway_sg_to_jb: { sg: [0.9, t] as [number, string] } },
  bikes: { '2701': { jb: [0, t] as [number, string] }, '2702': { jb: [3, t] as [number, string] }, '2704': { jb: [0, t] as [number, string] } },
};

describe('jamChecks (watch-only log)', () => {
  const rows = jamChecks(snapshot, advisories, cameras, now);
  it('logs the old Woodlands report: LTA raw jammed, faded to none in the app, the camera judging no queue', () => {
    expect(rows.find((r) => r.trip === 'causeway_sg_to_jb' && r.side === 'sg')).toEqual({
      at: new Date(now).toISOString(), trip: 'causeway_sg_to_jb', side: 'sg', lta_raw: 2, lta: 0, age_min: 607,
      crawl: 0, slow_km: null, road_min: 9, cam_ratio: 0.9, cam_min: 0, bikes: 3,
    });
  });
  it('logs the Second Link bridge crawl against the JB side, with no camera reading to judge it', () => {
    const r = rows.find((x) => x.trip === 'second_link_sg_to_jb' && x.side === 'jb');
    expect(r).toMatchObject({ lta_raw: 2, lta: 2, age_min: null, crawl: 0.65, cam_ratio: null, cam_min: null, bikes: null });
  });
  it('logs nothing where neither LTA nor a camera sees a jam', () => {
    expect(rows.filter((r) => r.trip.endsWith('jb_to_sg'))).toEqual([]);
    expect(rows).toHaveLength(2);
  });
  it('keeps a row for a report more than a week old, its age capped', () => {
    const old = { incidents: [{ ...snapshot.incidents[0], message: snapshot.incidents[0].message.replace('(19/12)', '(01/12)') }] };
    expect(jamChecks(old, advisories, cameras, now).find((r) => r.side === 'sg')?.age_min).toBe(10080);
  });
  it('logs a camera queue even when LTA says nothing', () => {
    const q = { ...cameras, queues: { causeway_jb_to_sg: { bridge: [2.4, t, 5] as [number, string, number] } } };
    expect(jamChecks({ incidents: [] }, { notices: [], bridges: null }, q, now)).toEqual([expect.objectContaining({ trip: 'causeway_jb_to_sg', side: 'sg', lta_raw: 0, cam_min: 5 })]);
  });
});
