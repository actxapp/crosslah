import { describe, expect, it } from 'vitest';
import { bikeSum, bikesFew, camsAge, checkpointJams, jamSigns, crowdFactor, crowdNow, estimateDrive, floorsOf, fresh, incidentDirection, incidentMinutes, queueKm, queueLine, bridgeKmNow, rangeOf, type DriveInputs } from './drive';
import prior from './drive.prior.json';

const base: DriveInputs = {
  crossing: 'causeway', direction: 'sg_to_jb', mode: 'car',
  F: 1, roadNow: 9, slowKmLocal: 0, jbKmh: null, bridge: null,
};

describe('estimateDrive', () => {
  it('quiet hour on the Causeway SG→JB reads quiet', () => {
    const e = estimateDrive(base);
    expect(e.level).toBe(1);
  });

  it('Friday-evening peak reaches 120+ min and reads jammed', () => {
    const e = estimateDrive({ ...base, F: 4, roadNow: 25, slowKmLocal: 2 });
    expect(e.hi).toBeGreaterThanOrEqual(110);
    expect(e.level).toBeGreaterThanOrEqual(4); // Jammed or Very jammed
  });

  it('motorbike is quicker than car for the same inputs', () => {
    const car = estimateDrive({ ...base, F: 3 });
    const moto = estimateDrive({ ...base, F: 3, mode: 'moto' });
    expect(moto.road + moto.checkpoints).toBeLessThan(car.road + car.checkpoints);
  });

  it('all-null inputs still give finite minutes and no live signals', () => {
    const e = estimateDrive({ ...base, F: null, roadNow: null, slowKmLocal: null });
    for (const v of [e.lo, e.hi, e.road, e.checkpoints]) expect(Number.isFinite(v) && v > 0).toBe(true);
    expect(e.live).toEqual([]);
  });

  it('LTA expressway time counts by how much slower it is than free flow, not its length (AYE to Tuas is ~27 min empty)', () => {
    const e = estimateDrive({ ...base, crossing: 'second_link', roadNow: 27 });
    expect(e.road).toBeCloseTo(12, 5);
    expect(e.level).toBe(1);
    const slow = estimateDrive({ ...base, crossing: 'second_link', roadNow: 54 });
    expect(slow.road).toBeCloseTo((12 + 4 * 24) / 5, 5); // LTA (trust 4) with the usual (weight 1)
  });
  it('Second Link JB→SG scales the road by √F', () => {
    const e = estimateDrive({ ...base, crossing: 'second_link', direction: 'jb_to_sg', F: 4, roadNow: null });
    expect(e.road).toBeCloseTo(12 * 2, 5);
  });

  it('slow Causeway bridge buses raise the bridge and the far checkpoint (its queue backs onto the bridge), clamped at 2.5×', () => {
    const calm = estimateDrive(base);
    const slow = estimateDrive({ ...base, bridge: [100, 5] });
    expect(slow.stages.jb).toBeCloseTo((calm.stages.jb + 2 * calm.stages.jb * 2.5) / 3, 5);
    expect(slow.stages.sg).toBeCloseTo(calm.stages.sg, 5);
    expect(slow.live).toContain('bridge');
  });

  it('slow JB-side bus speeds are the queue into the JB checkpoint (JB→SG), not the road', () => {
    const calm = estimateDrive({ ...base, direction: 'jb_to_sg', roadNow: null });
    const e = estimateDrive({ ...base, direction: 'jb_to_sg', roadNow: null, jbKmh: [10, 25] });
    expect(e.road).toBeCloseTo(10, 5);
    expect(e.stages.jb).toBeCloseTo((calm.stages.jb + 2 * (calm.stages.jb + 10 * 1.5)) / 3, 5);
    expect(e.slowest).toBe('jb');
    expect(e.live).toContain('jb');
  });
  it('JB-side buses faster than usual shorten the road a little, and the JB checkpoint down to 0.6× usual (v1.6.4)', () => {
    const calm = estimateDrive({ ...base, direction: 'jb_to_sg', roadNow: null });
    const e = estimateDrive({ ...base, direction: 'jb_to_sg', roadNow: null, jbKmh: [40, 25] });
    expect(e.road).toBeCloseTo((10 + 2 * 8) / 3, 5);
    expect(e.stages.jb).toBeCloseTo((calm.stages.jb + 2 * calm.stages.jb * (25 / 40)) / 3, 5);
    const empty = estimateDrive({ ...base, direction: 'jb_to_sg', roadNow: null, jbKmh: [100, 25] });
    expect(empty.stages.jb).toBeCloseTo((calm.stages.jb + 2 * calm.stages.jb * 0.6) / 3, 5);
  });
});

describe('live readings that clearly disagree with the usual (v1.6.4)', () => {
  it("the expressway votes against LTA's own measured usual, not the modelled one", () => {
    const peak: DriveInputs = { ...base, F: 4, roadNow: 9, roadUsualLta: 9, bridge: [2, 7] };
    const p0 = estimateDrive({ ...base, F: 4, roadNow: null });
    const L = (2 / 7) ** 0.6;
    // BKE at its usual time: no vote, so the quiet bridge alone keeps the usual at full weight
    expect(estimateDrive(peak).stages.jb).toBeCloseTo((p0.stages.jb + 2 * p0.stages.jb * L) / 3, 5);
    // BKE at half its usual: a second quieter reading, so the usual counts half
    expect(estimateDrive({ ...peak, roadUsualLta: 18 }).stages.jb).toBeCloseTo((0.5 * p0.stages.jb + 2 * p0.stages.jb * L) / 2.5, 5);
    // no measured usual: the expressway does not vote
    expect(estimateDrive({ ...peak, roadUsualLta: null }).stages.jb).toBeCloseTo((p0.stages.jb + 2 * p0.stages.jb * L) / 3, 5);
  });
  it('a bus reading with a zero in it never votes', () => {
    const e = estimateDrive({ ...back, bridge: [2, 0], jbKmh: [40, 25], crowd: 0.5, crowdN: 15 });
    const one = estimateDrive({ ...back, jbKmh: [40, 25], crowd: 0.5, crowdN: 15 });
    expect(e.stages.jb).toBeCloseTo(one.stages.jb, 5); // the bad bridge pair adds nothing, and the buses still vote
  });
  it('the cameras are one vote: their stages averaged', () => {
    const cams = estimateDrive({ ...back, cams: { sg: 0.3, bridge: 0.3 }, ages: { cams: 1 }, crowd: 0.5, crowdN: 15 });
    const usual = estimateDrive({ ...back, crowd: 0.5, crowdN: 15 });
    expect(cams.stages.bridge).toBeCloseTo((0.5 * calm.stages.bridge + 1 * calm.stages.bridge * 0.6) / 1.5, 5);
    expect(cams.stages.sg).toBeLessThan(usual.stages.sg);
  });
  it('a free-flowing LTA expressway can bring the road under its usual (incident minutes still add on top)', () => {
    const peak: DriveInputs = { ...base, F: 4, roadNow: 9 }; // usual road 10 × √4 = 20; LTA says free flow (10)
    expect(estimateDrive(peak).road).toBeCloseTo((20 + 4 * 10) / 5, 5);
  });
  const back: DriveInputs = { ...base, direction: 'jb_to_sg', roadNow: null };
  const calm = estimateDrive(back);
  it('a quiet bridge can pull its stages down to 0.4× usual, not just 0.7×', () => {
    const e = estimateDrive({ ...back, bridge: [1, 10] }); // 0.1× usual; 0.1^0.6 = 0.25 → floor 0.4
    expect(e.stages.bridge).toBeCloseTo((calm.stages.bridge + 2 * calm.stages.bridge * 0.4) / 3, 5);
    expect(e.stages.sg).toBeCloseTo((calm.stages.sg + 2 * calm.stages.sg * 0.4) / 3, 5);
  });
  it('bus readings are one source: Causeway bridge buses and JB buses both quiet keep the usual at full weight', () => {
    // buses queue in their own lanes while passengers clear immigration, so two bus readings are one kind of evidence
    const L = (2 / 7) ** 0.6;
    const e = estimateDrive({ ...back, bridge: [2, 7], jbKmh: [40, 25] }); // 25 Dec 2026 08:13: 2 min vs 7; 20 vs 14 km/h
    expect(e.stages.sg).toBeCloseTo((calm.stages.sg + 2 * calm.stages.sg * L) / 3, 5);
    expect(e.stages.jb).toBeCloseTo((calm.stages.jb + 2 * calm.stages.jb * (25 / 40)) / 3, 5);
  });
  it('a bus reading and people sharing, both clearly quieter: the usual counts half', () => {
    const L = (2 / 7) ** 0.6;
    const e = estimateDrive({ ...back, bridge: [2, 7], crowd: 0.5, crowdN: 15 });
    expect(e.stages.sg).toBeCloseTo((0.5 * calm.stages.sg + 2 * calm.stages.sg * L + 3 * calm.stages.sg * 0.6) / 5.5, 5);
    expect(e.stages.bridge).toBeCloseTo((0.5 * calm.stages.bridge + 2 * calm.stages.bridge * L) / 2.5, 5);
  });
  it('a bus reading and people sharing, both clearly busier: the usual counts half', () => {
    const e = estimateDrive({ ...back, jbKmh: [10, 25], crowd: 2, crowdN: 15 });
    expect(e.stages.sg).toBeCloseTo((0.5 * calm.stages.sg + 3 * calm.stages.sg * 2) / 3.5, 5);
  });
  it('the LTA expressway and the bridge, both clearly quieter (SG → JB): the usual counts half', () => {
    const peak: DriveInputs = { ...base, F: 4, roadNow: null };
    const p0 = estimateDrive(peak);
    const L = (2 / 7) ** 0.6;
    const e = estimateDrive({ ...peak, roadNow: 9, roadUsualLta: 18, bridge: [2, 7] }); // BKE at half LTA's usual
    expect(e.stages.jb).toBeCloseTo((0.5 * p0.stages.jb + 2 * p0.stages.jb * L) / 2.5, 5);
  });
  it('readings that disagree with each other keep the usual at full weight', () => {
    const L = (2 / 7) ** 0.6;
    const e = estimateDrive({ ...back, bridge: [2, 7], crowd: 2, crowdN: 15 }); // bridge quiet, people slow
    expect(e.stages.sg).toBeCloseTo((calm.stages.sg + 2 * calm.stages.sg * L + 3 * calm.stages.sg * 2) / 6, 5);
  });
  it('one reading alone, however clear, keeps the usual at full weight', () => {
    const L = (2 / 7) ** 0.6;
    const e = estimateDrive({ ...back, bridge: [2, 7] });
    expect(e.stages.sg).toBeCloseTo((calm.stages.sg + 2 * calm.stages.sg * L) / 3, 5);
  });
  it('readings within 25% of the usual are not counted as disagreeing', () => {
    const L = (2 / 7) ** 0.6;
    const e = estimateDrive({ ...back, bridge: [2, 7], crowd: 0.8, crowdN: 15 });
    expect(e.stages.sg).toBeCloseTo((calm.stages.sg + 2 * calm.stages.sg * L + 3 * calm.stages.sg * 0.8) / 6, 5);
  });
  it('agreeing readings make the estimate surer (a narrower range)', () => {
    const one = estimateDrive({ ...back, bridge: [2, 7], crowd: 0.8, crowdN: 15 });
    const two = estimateDrive({ ...back, bridge: [2, 7], crowd: 0.5, crowdN: 15 });
    expect(two.conf).toBeGreaterThan(one.conf);
  });
});

describe('live conditions', () => {
  it('rounds the range to the minute, not to 5', () => {
    const e = estimateDrive(base); // 10 road + 10 checkpoints, LTA road live (conf 0.8)
    expect([e.lo, e.hi]).toEqual([18, 25]);
  });

  it('an accident heading to the checkpoint adds to the SG→JB road, not to JB→SG', () => {
    const acc = [{ type: 'Accident', message: '(16/12)17:05 Accident on BKE (towards Woodlands) after Mandai Rd Exit.' }];
    const out = estimateDrive({ ...base, incidents: acc });
    expect(out.road).toBeCloseTo(18, 5); // in the usual and in the LTA road reading, so a stale reading cannot drop it
    expect(out.live).toContain('incident');
    const back = estimateDrive({ ...base, direction: 'jb_to_sg', roadNow: null, incidents: acc });
    expect(back.live).not.toContain('incident');
  });

  it('on the Causeway itself "towards Johor" is SG→JB and "towards Woodlands Checkpoint" is JB→SG', () => {
    expect(incidentDirection('Heavy Traffic on Woodlands Causeway (towards Johor).')).toBe('sg_to_jb');
    expect(incidentDirection('Heavy Traffic on Woodlands Causeway (towards Woodlands Checkpoint).')).toBe('jb_to_sg');
    expect(incidentDirection('Vehicle breakdown on AYE (towards Tuas) after Tuas West Rd.')).toBe('sg_to_jb');
    expect(incidentDirection('Roadwork on AYE (towards City) after Tuas Checkpoint.')).toBe('jb_to_sg');
    expect(incidentDirection('Roadwork on Woodlands Rd.')).toBeNull();
    expect(incidentDirection("(16/12)17:58 Heavy Traffic on BKE (towards W'lands) at SLE Exit.")).toBe('sg_to_jb'); // LTA's abbreviation
    expect(incidentDirection('Accident on PIE (towards Tuas) after Jln Ahmad Ibrahim.')).toBe('sg_to_jb');
  });

  it('an incident with no direction counts half, and incidents together cap at 20 min', () => {
    const half = estimateDrive({ ...base, incidents: [{ type: 'Accident', message: 'Accident on Woodlands Rd.' }] });
    expect(half.road).toBeCloseTo(14, 5);
    const many = Array.from({ length: 5 }, () => ({ type: 'Road Block', message: 'Road Block on BKE (towards Woodlands).' }));
    expect(estimateDrive({ ...base, incidents: many }).road).toBeCloseTo(30, 5);
  });

  it('rain slows the usual road by threshold and shows as live', () => {
    const at = (mm: number) => estimateDrive({ ...base, roadNow: null, rainMm: mm });
    expect(at(0).road).toBeCloseTo(10, 5);
    expect(at(0).live).not.toContain('rain');
    expect(at(0.5).road).toBeCloseTo(10.5, 5);
    expect(at(3).road).toBeCloseTo(11.2, 5);
    expect(at(8).road).toBeCloseTo(12, 5);
    expect(at(8).live).toContain('rain');
  });

  it('a holiday factor raises the checkpoints fully and the road by its square root', () => {
    const e = estimateDrive({ ...base, roadNow: null, holiday: 1.44 });
    expect(e.checkpoints).toBeCloseTo(10 * 1.44, 5);
    expect(e.road).toBeCloseTo(10 * 1.2, 5);
    expect(e.live).toContain('holiday');
    expect(estimateDrive({ ...base, holiday: 1 }).live).not.toContain('holiday');
  });

  it('measured crowd time pulls each checkpoint towards usual × measured ratio, clamped to 0.6–2.5', () => {
    const cp = (q: number) => 3 + 2 * ((3.5 + 3 * 3.5 * q) / 4); // quiet bridge 3, each checkpoint 3.5, trust 3
    expect(estimateDrive({ ...base, crowd: 1.5 }).checkpoints).toBeCloseTo(cp(1.5), 5);
    expect(estimateDrive({ ...base, crowd: 9 }).checkpoints).toBeCloseTo(cp(2.5), 5);
    expect(estimateDrive({ ...base, crowd: 0.1 }).checkpoints).toBeCloseTo(cp(0.6), 5);
    expect(estimateDrive({ ...base, crowd: 1.5 }).live).toContain('crowd');
  });

  it('the jam level reacts to live conditions, not only to the hour', () => {
    const calm = estimateDrive(base);
    const bad = estimateDrive({ ...base, rainMm: 8, crowd: 2, incidents: [{ type: 'Accident', message: 'Accident on BKE (towards Woodlands).' }] });
    expect(bad.level).toBeGreaterThan(calm.level);
  });
});

describe('crowdFactor', () => {
  const typical = { ciq_a: [[3, 18, 20, 0]] as [number, number, number, number][], ciq_b: [[3, 18, 10, 0]] as [number, number, number, number][] };
  it('is measured checkpoint minutes ÷ usual minutes over zones with at least 5 people sharing', () => {
    const zones = { ciq_a: [5, 2, 30, 40, 0], ciq_b: [6, 2, 15, 20, 0] } as Record<string, [number | null, number | null, number | null, number | null, number]>;
    expect(crowdFactor(zones, typical, 3, 18)).toBeCloseTo(45 / 30, 5);
  });
  it('ignores zones with fewer than 5 people and returns null when none qualify', () => {
    const zones = { ciq_a: [4, 2, 60, 80, 0], ciq_b: [null, null, null, null, 0] } as Record<string, [number | null, number | null, number | null, number | null, number]>;
    expect(crowdFactor(zones, typical, 3, 18)).toBeNull();
    expect(crowdFactor(undefined, typical, 3, 18)).toBeNull();
  });
});

describe('stages and reasons', () => {
  it('splits the checkpoint part into SG checkpoint, bridge and JB checkpoint that add up', () => {
    const e = estimateDrive({ ...base, sgShare: 0.6 });
    const s = e.stages;
    expect(s.sg + s.bridge + s.jb).toBeCloseTo(e.checkpoints, 5);
    expect(s.bridge).toBeCloseTo(3, 5); // quiet Causeway bridge
    expect(s.sg / (s.sg + s.jb)).toBeCloseTo(0.6, 5);
  });
  it('slow buses on the bridge show up in the bridge part', () => {
    const calm = estimateDrive(base).stages.bridge;
    expect(estimateDrive({ ...base, bridge: [12, 6] }).stages.bridge).toBeGreaterThan(calm * 1.3);
  });
  it('without a share the two checkpoints split evenly', () => {
    const s = estimateDrive(base).stages;
    expect(s.sg).toBeCloseTo(s.jb, 5);
  });
  it('gives the minutes each live condition adds', () => {
    const e = estimateDrive({ ...base, rainMm: 8, incidents: [{ type: 'Accident', message: 'Accident on BKE (towards Woodlands).' }] });
    const r = Object.fromEntries(e.reasons.map((x) => [x.k, x.add]));
    expect(r.incident).toBeGreaterThan(6); // 8 inside LTA's road reading (4 of 5 of the weight)
    expect(r.rain).toBeUndefined(); // LTA's live road time already shows the rain
    expect(e.reasons.map((x) => x.k)).not.toContain('holiday');
  });
});

describe('incidentDirection with a capital "Towards"', () => {
  it('reads the road before the bracket, not the destination', () => {
    expect(incidentDirection('Accident on AYE (Towards Tuas Checkpoint Link)')).toBe('sg_to_jb');
    expect(incidentDirection('Accident on Second Link (Towards Johor)')).toBe('sg_to_jb');
    expect(incidentDirection('Accident on Second Link (Towards AYE)')).toBe('jb_to_sg');
  });
});

describe('night-time realism (17 Dec 2026, 1 am, empty roads read "Busy")', () => {
  it('does not add minutes for road works: LTA travel times and road speeds already show any effect', () => {
    const works = [{ type: 'Roadwork', message: "(16/12)23:51 Road Works on BKE (towards W'lands) after SLE. Avoid lane 1." }];
    expect(incidentMinutes(works, 'sg_to_jb')).toBe(0);
  });
  it('ignores incidents on roads that are not on the way to the checkpoint', () => {
    const off = [{ type: 'Accident', message: 'Accident on Gambas Avenue (towards Woodlands Avenue 9) after Woodlands Avenue 8.' }];
    expect(incidentMinutes(off, 'sg_to_jb')).toBe(0);
    const on = [{ type: 'Accident', message: "Accident on BKE (towards W'lands) after Dairy Farm Rd." }];
    expect(incidentMinutes(on, 'sg_to_jb')).toBe(8);
  });
  it('treats the checkpoint service road and a little slow road (traffic lights) as normal', () => {
    expect(queueKm({ 'WOODLANDS CHECKPOINT SERVICE ROAD': [0.85, 0.66], 'WOODLANDS CENTRE ROAD': [2.31, 0.34], 'BUKIT TIMAH EXPRESSWAY': [2.95, 0.14] })).toBe(0);
    expect(queueKm({ 'JALAN AHMAD IBRAHIM': [2.8, 0.87], 'TUAS WEST DRIVE': [2.02, 0.31] })).toBeCloseTo(0.58, 2);
  });
});

describe('bottleneck: which checkpoint is jammed (Woodlands, 18 Dec 2026, 1 am: SG side jammed, bridge clear)', () => {
  const now = Date.parse('2026-12-17T17:00:00Z');
  const atCheckpoint = { type: 'Heavy Traffic', message: "(18/12)00:28 Heavy Traffic on BKE (towards W'lands) at Woodlands Checkpoint Exit." };
  it('reads LTA heavy traffic at the checkpoint as an SG checkpoint jam, for SG→JB only', () => {
    expect(checkpointJams([atCheckpoint], [], 'causeway', 'sg_to_jb', now)).toEqual({ sg: 2, jb: 0 });
    expect(checkpointJams([atCheckpoint], [], 'causeway', 'jb_to_sg', now)).toEqual({ sg: 0, jb: 0 });
    expect(checkpointJams([atCheckpoint], [], 'second_link', 'sg_to_jb', now)).toEqual({ sg: 0, jb: 0 });
  });
  it('heavy traffic on the bridge towards Johor is the JB checkpoint backing up; towards Woodlands is the SG one', () => {
    const toJohor = { type: 'Heavy Traffic', message: 'Heavy Traffic on Woodlands Causeway (towards Johor).' };
    const toSg = { type: 'Heavy Traffic', message: 'Heavy Traffic on Woodlands Causeway (towards Woodlands Checkpoint).' };
    expect(checkpointJams([toJohor], [], 'causeway', 'sg_to_jb', now)).toEqual({ sg: 0, jb: 2 });
    expect(checkpointJams([toSg], [], 'causeway', 'jb_to_sg', now)).toEqual({ sg: 2, jb: 0 });
  });
  it('an LTA notice about heavy traffic entering the checkpoint is a lighter SG jam while under 4 hours old', () => {
    const n = { text: '17/12/2026 16:25-Bus services 170 and 170X have been diverted ... due to heavy traffic entering Woodlands Checkpoint.', at: '2026-12-17T15:00:00Z' };
    expect(checkpointJams([], [n], 'causeway', 'sg_to_jb', now)).toEqual({ sg: 1, jb: 0 });
    expect(checkpointJams([], [{ ...n, at: '2026-12-17T08:26:14Z' }], 'causeway', 'sg_to_jb', now)).toEqual({ sg: 0, jb: 0 });
  });
  it('a jammed SG checkpoint makes the trip read jammed, with the SG checkpoint as the slowest part', () => {
    const e = estimateDrive({ ...base, F: 1.25, incidents: [atCheckpoint], jams: { sg: 2, jb: 0 }, bridge: [1, null] });
    expect(e.level).toBeGreaterThanOrEqual(4); // Jammed or Very jammed
    expect(e.lo).toBeGreaterThanOrEqual(45);
    expect(e.slowest).toBe('sg');
    expect(e.live).toContain('jam');
    expect(e.reasons[0].k).toBe('jam');
  });
  it('a checkpoint jam is not also counted as a road incident', () => {
    const e = estimateDrive({ ...base, incidents: [atCheckpoint], jams: { sg: 2, jb: 0 } });
    expect(e.road).toBeCloseTo(10, 5);
    expect(e.live).not.toContain('incident');
  });
  it('slow bridge buses name the far (JB) checkpoint as the slowest part', () => {
    const e = estimateDrive({ ...base, F: 2, bridge: [15, 3] });
    expect(e.slowest).toBe('jb');
  });
  it('bridge buses without a usual figure are left out (they are not the same measure as a quiet crossing)', () => {
    const e = estimateDrive({ ...base, bridge: [1, null] });
    expect(e.live).not.toContain('bridge');
    expect(e.stages.jb).toBeCloseTo(estimateDrive(base).stages.jb, 5);
  });
  it('"towards Tuas Checkpoint" alone is a slow road, not a checkpoint jam', () => {
    const inc = [{ type: 'Heavy Traffic', message: 'Heavy Traffic on AYE (towards Tuas Checkpoint) after Jalan Ahmad Ibrahim Exit.' }];
    expect(checkpointJams(inc, [], 'second_link', 'sg_to_jb', now)).toEqual({ sg: 0, jb: 0 });
    const e = estimateDrive({ ...base, crossing: 'second_link', roadNow: 27, incidents: inc, jams: { sg: 0, jb: 0 } });
    expect(e.live).toContain('incident');
  });
  it('heavy traffic that is not a jam for this trip still adds road minutes', () => {
    const noDir = [{ type: 'Heavy Traffic', message: 'Heavy Traffic on Woodlands Causeway.' }];
    const e = estimateDrive({ ...base, incidents: noDir, jams: checkpointJams(noDir, [], 'causeway', 'sg_to_jb', now) });
    expect(e.road).toBeCloseTo(13, 5);
  });
  it('a motorbike: the jam minutes are not scaled, the usual is', () => {
    const e = estimateDrive({ ...base, mode: 'moto', jams: { sg: 2, jb: 0 } });
    expect(e.stages.sg).toBeCloseTo((0.6 * 3.5 + 4 * 45) / 5, 5);
  });
  it('on a quiet night nothing is the slowest part', () => {
    expect(estimateDrive(base).slowest).toBeNull();
  });
});

describe('TomTom delay for this visitor', () => {
  it('pulls the road towards the quiet road plus the delay, with trust 2 against LTA\'s 4', () => {
    const e = estimateDrive({ ...base, ttDelay: 15 });
    expect(e.road).toBeCloseTo((5 * 10 + 2 * 25) / 7, 5);
    expect(e.live).toContain('tomtom');
    expect(e.reasons.find((r) => r.k === 'tomtom')?.add).toBeCloseTo((5 * 10 + 2 * 25) / 7 - 10, 5);
  });
  it('does not count the same checkpoint queue twice when LTA reports the jam', () => {
    const jam = estimateDrive({ ...base, jams: { sg: 2, jb: 0 } });
    const both = estimateDrive({ ...base, jams: { sg: 2, jb: 0 }, ttDelay: 35 });
    expect(both.road + both.checkpoints).toBeLessThanOrEqual(jam.road + jam.checkpoints + 2);
  });
  it('adds nothing when LTA already shows a slower road', () => {
    const e = estimateDrive({ ...base, roadNow: 27, ttDelay: 3 });
    expect(e.road).toBeCloseTo(estimateDrive({ ...base, roadNow: 27 }).road, 5);
    expect(e.live).not.toContain('tomtom');
  });
  it('a 1-minute delay on a quiet motorbike trip adds under a minute, not the car-to-bike gap', () => {
    const quiet = estimateDrive({ ...base, mode: 'moto' });
    const e = estimateDrive({ ...base, mode: 'moto', ttDelay: 1 });
    const add = e.road + e.checkpoints - (quiet.road + quiet.checkpoints);
    expect(add).toBeGreaterThan(0);
    expect(add).toBeLessThanOrEqual(1);
  });
  it('adds no more than the delay when LTA shows the road faster than usual', () => {
    const fast = estimateDrive({ ...base, roadNow: 7.2 });
    const e = estimateDrive({ ...base, roadNow: 7.2, ttDelay: 1 });
    expect(e.road - fast.road).toBeLessThanOrEqual(1 + 1e-9);
  });
});

describe('TomTom delay split by where it is (ttParts)', () => {
  const sl: DriveInputs = { crossing: 'second_link', direction: 'jb_to_sg', mode: 'car', F: 1, roadNow: null, slowKmLocal: null, jbKmh: null, bridge: null };
  it('puts a Johor-side delay on the Johor checkpoint, with double weight where nothing else live shows it', () => {
    const quiet = estimateDrive(sl);
    const e = estimateDrive({ ...sl, ttParts: { road: 0, jb: 10, bridge: 0, sg: 0 } });
    expect(e.stages.jb - quiet.stages.jb).toBeCloseTo((4 * 10) / 5, 5);
    expect(e.road).toBeCloseTo(quiet.road, 5);
    expect(e.live).toContain('tomtom');
    expect(e.reasons.find((r) => r.k === 'tomtom')?.add).toBeGreaterThan(7);
  });
  it('weighs 2 where other live data covers that part (buses at BSI)', () => {
    const cw: DriveInputs = { ...sl, crossing: 'causeway', jbKmh: [8, 8] };
    const before = estimateDrive(cw);
    const e = estimateDrive({ ...cw, ttParts: { road: 0, jb: 10, bridge: 0, sg: 0 } });
    expect(e.stages.jb - before.stages.jb).toBeCloseTo((2 * 10) / 5, 5);
  });
  it('a bridge delay raises the bridge, not the road', () => {
    const e = estimateDrive({ ...base, ttParts: { road: 0, sg: 0, bridge: 6, jb: 0 } });
    expect(e.road).toBeCloseTo(estimateDrive(base).road, 5);
    expect(e.stages.bridge).toBeGreaterThan(estimateDrive(base).stages.bridge + 3);
  });
  it('never lowers a part other data shows slower', () => {
    const jam = estimateDrive({ ...base, jams: { sg: 2, jb: 0 } });
    const e = estimateDrive({ ...base, jams: { sg: 2, jb: 0 }, ttParts: { road: 0, sg: 0, bridge: 0, jb: 0 } });
    expect(e.stages).toEqual(jam.stages);
    expect(e.road).toBeCloseTo(jam.road, 5);
  });
  it('does not count the delay it placed a second time', () => {
    const e = estimateDrive({ ...base, ttDelay: 6, ttParts: { road: 0, sg: 0, bridge: 6, jb: 0 } });
    expect(e.road).toBeCloseTo(estimateDrive(base).road, 5);
  });
  it('delay TomTom could not place (no slow stretches sent) still counts, as the whole-trip delay did', () => {
    const e = estimateDrive({ ...base, ttDelay: 12, ttParts: { road: 0, sg: 0, bridge: 0, jb: 0 } });
    expect(e.road).toBeCloseTo(estimateDrive({ ...base, ttDelay: 12 }).road, 5);
    expect(e.live).toContain('tomtom');
  });
  it('a bridge delay comes before the camera floor, so one queue is not counted on the bridge and the checkpoint', () => {
    const cw: DriveInputs = { ...base, direction: 'jb_to_sg', roadNow: null, slowKmLocal: null, camFloors: { sg: 20 } };
    const withTt = estimateDrive({ ...cw, ttParts: { road: 0, sg: 0, bridge: 12, jb: 0 } });
    const camOnly = estimateDrive(cw);
    // the floor stands on the bridge: what TomTom put on the bridge comes off the Woodlands floor
    expect(withTt.road + withTt.checkpoints).toBeLessThan(camOnly.road + camOnly.checkpoints + 12 - 3);
  });
});

describe('jam reason', () => {
  it('counts the whole jam, not jam minus the incident minutes it replaces', () => {
    const inc = [{ type: 'Heavy Traffic', message: '(18/12)01:00 Heavy Traffic on BKE (towards Woodlands Checkpoint) at Woodlands Checkpoint.' }];
    const jams = checkpointJams(inc as never, [], 'causeway', 'sg_to_jb', Date.parse('2026-12-17T17:30:00Z'));
    const e = estimateDrive({ ...base, incidents: inc as never, jams });
    const none = estimateDrive({ ...base, incidents: inc as never, jams: { sg: 0, jb: 0 } });
    const r = e.reasons.find((x) => x.k === 'jam');
    expect(r?.add).toBeCloseTo(e.road + e.checkpoints - (none.road + none.checkpoints), 5);
  });
});

describe('bridge crawl (LTA speed bands on the SG half of the bridge)', () => {
  const now = Date.parse('2026-12-18T05:00:00Z');
  it('a crawl into Tuas makes the SG checkpoint jammed for JB to Singapore', () => {
    expect(checkpointJams([], [], 'second_link', 'jb_to_sg', now, 0.7)).toEqual({ sg: 2, jb: 0 });
    expect(checkpointJams([], [], 'second_link', 'jb_to_sg', now, 0.4)).toEqual({ sg: 1, jb: 0 });
  });
  it('a crawl on the bridge out of Singapore means the JB checkpoint queue has backed onto it', () => {
    expect(checkpointJams([], [], 'causeway', 'sg_to_jb', now, 0.65)).toEqual({ sg: 0, jb: 2 });
  });
  it('a short crawl near the end of the bridge is not a jam', () => {
    expect(checkpointJams([], [], 'causeway', 'jb_to_sg', now, 0.29)).toEqual({ sg: 0, jb: 0 });
    expect(checkpointJams([], [], 'causeway', 'jb_to_sg', now, null)).toEqual({ sg: 0, jb: 0 });
  });
  it('keeps the stronger of an LTA report and the bridge reading', () => {
    const inc = [{ type: 'Heavy Traffic', message: '(18/12)12:40 Heavy Traffic on BKE (towards W\'lands) at Woodlands Checkpoint.' }];
    expect(checkpointJams(inc, [], 'causeway', 'sg_to_jb', now, 0.4).sg).toBe(2);
  });
});

describe('JB bus speed needs a usual value on the same scale', () => {
  it('is not used without a usual speed for this hour', () => {
    const e = estimateDrive({ ...base, direction: 'jb_to_sg', roadNow: null, jbKmh: [2, null] });
    expect(e.live).not.toContain('jb');
  });
});

describe('weighting the sources (18 Dec 2026)', () => {
  it("no live inputs give today's numbers (Plan tab and forecasts do not move)", () => {
    for (const { i, o } of prior as unknown as { i: DriveInputs; o: { lo: number; hi: number; road: number; stages: Record<string, number>; level: number } }[]) {
      const e = estimateDrive(i);
      expect(e.road).toBeCloseTo(o.road, 6);
      for (const k of ['sg', 'bridge', 'jb'] as const) expect(e.stages[k]).toBeCloseTo(o.stages[k], 6);
      // v1.5 splits the old Smooth (1) into Quiet/Normal and the old Jammed (3) into Jammed/Very jammed; Busy is unchanged
      const old = e.level <= 2 ? 1 : e.level === 3 ? 2 : 3;
      expect([e.lo, e.hi, old]).toEqual([o.lo, o.hi, o.level]);
    }
  });
  it('an LTA jam pulls the SG checkpoint up strongly, and measured data can pull it back', () => {
    const q = { ...base, roadNow: null };
    const p = estimateDrive(q).stages.sg;
    expect(estimateDrive({ ...q, jams: { sg: 2, jb: 0 } }).stages.sg).toBeCloseTo((p + 4 * 45) / 5, 5);
    expect(estimateDrive({ ...q, jams: { sg: 2, jb: 0 }, crowd: 1.2, crowdN: 15 }).stages.sg).toBeCloseTo((p + 4 * 45 + 3 * p * 1.2) / 8, 5);
  });
  it('a reading fades between 10 and 20 minutes old', () => {
    expect([fresh(5), fresh(15), fresh(25), fresh(undefined), fresh(NaN), fresh(-3)]).toEqual([1, 0.5, 0, 1, 1, 1]);
  });
  it('a 15-minute-old LTA road reading counts half', () => {
    const e = estimateDrive({ ...base, roadNow: 18, ages: { road: 15 } });
    expect(e.road).toBeCloseTo((10 + 2 * 20) / 3, 5);
    expect(estimateDrive({ ...base, roadNow: 18, ages: { road: 25 } }).live).not.toContain('road');
  });
  it('rain and a holiday barely move a live LTA road reading (it already shows them)', () => {
    const plain = estimateDrive({ ...base, roadNow: 18 }).road;
    const wet = estimateDrive({ ...base, roadNow: 18, rainMm: 8, holiday: 1.44 }).road;
    expect(wet - plain).toBeCloseTo((10 * 1.2 * 1.2 - 10) / 5, 5); // only through the usual, weight 1 of 5
  });
  it('fewer people sharing their location count less', () => {
    const q = { ...base, roadNow: null, crowd: 2 };
    const few = estimateDrive({ ...q, crowdN: 5 }).stages.sg, many = estimateDrive({ ...q, crowdN: 30 }).stages.sg;
    expect(few).toBeCloseTo((3.5 + 1 * 7) / 2, 5);
    expect(many).toBeCloseTo((3.5 + 3 * 7) / 4, 5);
    expect(crowdNow({ a: [6, 0, 20, 0, 0], b: [9, 0, 10, 0, 0] }, { a: [[1, 2, 10]], b: [[1, 2, 10]] }, 1, 2)).toEqual({ r: 1.5, n: 15 });
  });
  it('camera counts count with trust 1, per stage', () => {
    const q = { ...base, roadNow: null };
    const e = estimateDrive({ ...q, cams: { sg: 2 } });
    expect(e.stages.sg).toBeCloseTo((3.5 + 7) / 2, 5);
    expect(e.stages.jb).toBeCloseTo(3.5, 5);
    expect(e.live).toContain('cams');
    expect(estimateDrive({ ...q, cams: { sg: 2 }, ages: { cams: 30 } }).live).not.toContain('cams');
  });
  it('the range narrows a little as more live data is behind the number', () => {
    expect(rangeOf(100, 0)).toEqual([80, 135]);
    expect(rangeOf(100, 1)).toEqual([90, 120]);
    expect(estimateDrive({ ...base, roadNow: null }).conf).toBe(0);
    expect(estimateDrive(base).conf).toBeCloseTo(0.8, 5);
  });
});

describe('review fixes (18 Dec 2026)', () => {
  const acc = [{ type: 'Accident', message: '(16/12)17:05 Accident on BKE (towards Woodlands) after Mandai Rd Exit.' }];
  it('keeps the accident minutes when the LTA road reading has gone stale', () => {
    const none = estimateDrive({ ...base, roadNow: null, incidents: acc }).road;
    const stale = estimateDrive({ ...base, incidents: acc, ages: { road: 25 } }).road;
    const half = estimateDrive({ ...base, incidents: acc, ages: { road: 15 } }).road;
    expect(stale).toBeCloseTo(none, 5);
    expect(half).toBeGreaterThanOrEqual(none - 1e-9);
  });
});

describe('camera reading age (review, 18 Dec 2026)', () => {
  const now = Date.parse('2026-12-18T10:20:00Z');
  it('is the oldest reading, in minutes', () => {
    expect(camsAge(['2026-12-18T10:15:00Z', '2026-12-18T10:10:00Z'], now)).toBe(10);
  });
  it('counts a missing or unreadable time as stale, so it adds nothing', () => {
    expect(fresh(camsAge(['not a time', '2026-12-18T10:15:00Z'], now))).toBe(0);
    expect(fresh(camsAge([], now))).toBe(0);
  });
});

describe('camera queue reach floors (19 Dec 2026)', () => {
  const q = { ...base, F: 1 };
  it('a queue seen far back raises the checkpoint to at least the crawl time, and says cameras did it', () => {
    const e = estimateDrive({ ...q, camFloors: { sg: 27 }, ages: { cams: 2 } });
    expect(e.stages.sg).toBeGreaterThanOrEqual(27);
    expect(e.live).toContain('cams');
  });
  it('a floor 20 minutes old adds nothing', () => {
    const plain = estimateDrive(q);
    const stale = estimateDrive({ ...q, camFloors: { sg: 27 }, ages: { cams: 25 } });
    expect(stale.stages.sg).toBeCloseTo(plain.stages.sg, 9);
    expect(stale.live).not.toContain('cams');
  });
  it('scales for motorbikes like the rest of the checkpoint', () => {
    const e = estimateDrive({ ...q, mode: 'moto', camFloors: { sg: 27 }, ages: { cams: 2 } });
    expect(e.stages.sg).toBeGreaterThanOrEqual(27 * 0.6 - 1e-9);
    expect(e.stages.sg).toBeLessThan(27);
  });
  it('does not count the approach queue twice: a road already slow by the floor or more adds nothing at the checkpoint', () => {
    const jam = { ...q, roadNow: 36, slowKmLocal: 4, ages: { cams: 2 } };
    const plain = estimateDrive(jam);
    const floored = estimateDrive({ ...jam, camFloors: { sg: 27 } });
    expect(plain.road - 10).toBeGreaterThan(27);
    expect(floored.stages.sg).toBeCloseTo(plain.stages.sg, 9);
  });
  it('takes the road\'s slow-down off the floor when it is smaller', () => {
    const jam = { ...q, roadNow: 18, ages: { cams: 2 } };
    const plain = estimateDrive(jam);
    const floored = estimateDrive({ ...jam, camFloors: { sg: 27 } });
    const over = plain.road - 10;
    expect(over).toBeGreaterThan(2);
    expect(floored.stages.sg).toBeCloseTo(27 - over, 6);
  });
  it('a far-checkpoint floor (SG on the way back) has the bridge slow-down taken off instead', () => {
    const back = { ...q, crossing: 'second_link' as const, direction: 'jb_to_sg' as const, roadNow: null, ages: { cams: 2 } };
    const plain = estimateDrive(back);
    const floored = estimateDrive({ ...back, camFloors: { sg: 25 } });
    expect(floored.stages.sg).toBeGreaterThanOrEqual(25 - Math.max(0, plain.stages.bridge - 5) - 1e-9);
    expect(floored.live).toContain('cams');
  });
  it('a part-fresh floor (15 min old) counts half', () => {
    const e = estimateDrive({ ...q, camFloors: { sg: 40 }, ages: { cams: 15 } });
    expect(e.stages.sg).toBeCloseTo(20, 6);
  });
  it('reads floors from a snapshot, old two-value entries included', () => {
    expect(floorsOf({ sg: [2, 'x', 27], jb: [1.2, 'x'] })).toEqual({ sg: 27 });
    expect(floorsOf(null)).toBeNull();
  });
  it('never lowers a part that is already longer', () => {
    const plain = estimateDrive(q);
    const low = estimateDrive({ ...q, camFloors: { sg: 0.5 }, ages: { cams: 2 } });
    expect(low.stages.sg).toBeCloseTo(plain.stages.sg, 9);
  });
});

describe('old LTA jam reports fade unless something live confirms them (20 Dec 2026, 1 am: a 14:53 report still listed)', () => {
  const now = Date.parse('2026-12-19T17:00:00Z'); // 20 Dec, 1:00 am in Singapore
  const at = (hhmm: string, day = '20/12') => ({ type: 'Heavy Traffic', message: `(${day})${hhmm} Heavy Traffic on BKE (towards W'lands) at Woodlands Checkpoint Exit.` });
  const jam = (inc: { type: string; message: string }, confirm?: { sg: boolean; jb: boolean }) =>
    checkpointJams([inc], [], 'causeway', 'sg_to_jb', now, null, confirm).sg;
  it('counts fully for 2 hours, then as likely, then not after 4 hours', () => {
    expect(jam(at('23:30', '19/12'))).toBe(2);
    expect(jam(at('22:00', '19/12'))).toBe(1);
    expect(jam(at('14:53', '19/12'))).toBe(0);
  });
  it('keeps counting fully while a live reading confirms it', () => {
    expect(jam(at('22:00', '19/12'), { sg: true, jb: false })).toBe(2);
    expect(jam(at('14:53', '19/12'), { sg: true, jb: false })).toBe(2);
    expect(jam(at('14:53', '19/12'), { sg: false, jb: true })).toBe(0);
  });
  it('a report timed a little ahead of our clock counts as new, not as a year old', () => {
    expect(jam(at('01:20'))).toBe(2);
  });
  it('a date that does not exist is read as no time (counts as before)', () => {
    expect(jam(at('14:53', '31/02'))).toBe(2);
  });
  it('a report with no time on it counts as before', () => {
    expect(jam({ type: 'Heavy Traffic', message: "Heavy Traffic on BKE (towards W'lands) at Woodlands Checkpoint Exit." })).toBe(2);
  });
  it('reads a report from the last day of the year just after midnight', () => {
    const ny = Date.parse('2026-12-31T16:30:00Z'); // 1 Jan 2027, 0:30 am
    const inc = { type: 'Heavy Traffic', message: "(31/12)23:30 Heavy Traffic on BKE (towards W'lands) at Woodlands Checkpoint Exit." };
    expect(checkpointJams([inc], [], 'causeway', 'sg_to_jb', ny).sg).toBe(2);
  });
  it('an old report on the bridge is kept by a live sign at the far checkpoint', () => {
    const inc = { type: 'Heavy Traffic', message: '(19/12)14:53 Heavy Traffic on Woodlands Causeway (towards Johor).' };
    expect(checkpointJams([inc], [], 'causeway', 'sg_to_jb', now).jb).toBe(0);
    expect(checkpointJams([inc], [], 'causeway', 'sg_to_jb', now, null, { sg: false, jb: true }).jb).toBe(2);
  });
  it('the bridge crawl is live, so it does not fade', () => {
    expect(checkpointJams([], [], 'second_link', 'sg_to_jb', now, 0.65)).toEqual({ sg: 0, jb: 2 });
  });
});

describe('jamSigns: live readings that confirm a checkpoint jam', () => {
  const now = Date.parse('2026-12-19T17:00:00Z');
  const t = '2026-12-20T00:56:00+08:00', old = '2026-12-20T00:30:00+08:00';
  const sg = (o: Omit<Parameters<typeof jamSigns>[2], 'now'>) => jamSigns('causeway', 'sg_to_jb', { ...o, now });
  it('SG → JB: slow roads into the checkpoint, a crawling expressway or a camera queue there confirm the SG side', () => {
    expect(sg({ slowKm: 0.6 })).toEqual({ sg: true, jb: false });
    expect(sg({ slowKm: 0.2 })).toEqual({ sg: false, jb: false });
    expect(sg({ roadNow: 14 })).toEqual({ sg: true, jb: false }); // BKE at 1.5x its free-flow 9 min
    expect(sg({ roadNow: 12 })).toEqual({ sg: false, jb: false });
    expect(jamSigns('second_link', 'sg_to_jb', { now, roadNow: 41 })).toEqual({ sg: true, jb: false }); // AYE, free-flow 27
    expect(sg({ queue: { sg: [2.1, t, 27] } })).toEqual({ sg: true, jb: false });
    expect(sg({ queue: { sg: [1.1, t] } })).toEqual({ sg: false, jb: false });
  });
  it('a bridge crawl or a bridge camera queue confirms the far (JB) side', () => {
    expect(sg({ crawl: 0.3 })).toEqual({ sg: false, jb: true });
    expect(sg({ queue: { bridge: [2, t, 5] } })).toEqual({ sg: false, jb: true });
  });
  it('a camera queue over 20 minutes old confirms nothing', () => {
    expect(sg({ queue: { sg: [2.1, old, 27], bridge: [2, old, 5] } })).toEqual({ sg: false, jb: false });
  });
  it('JB → SG: the bridge or a queue at the SG booths confirms the SG side; nothing live sees the JB side', () => {
    expect(jamSigns('causeway', 'jb_to_sg', { now, crawl: 0.4 })).toEqual({ sg: true, jb: false });
    expect(jamSigns('causeway', 'jb_to_sg', { now, slowKm: 5, roadNow: 40, queue: { bridge: [2, t, 5] } })).toEqual({ sg: true, jb: false });
    expect(jamSigns('second_link', 'jb_to_sg', { now, queue: { sg: [2, t, 2] } })).toEqual({ sg: true, jb: false });
    expect(jamSigns('causeway', 'jb_to_sg', { now, roadNow: 40 })).toEqual({ sg: false, jb: false });
  });
});

describe('bikesFew: the cameras see almost no motorbikes going this way', () => {
  const now = Date.parse('2026-12-19T17:00:00Z');
  const t = '2026-12-20T00:56:00+08:00', old = '2026-12-20T00:30:00+08:00';
  const cw = (a: number, b: number, c: number, at = t) => ({ '2701': { jb: [a, at] as [number, string] }, '2702': { jb: [b, t] as [number, string] }, '2704': { jb: [c, t] as [number, string] } });
  it('4 or fewer across the crossing\'s cameras, each with a fresh frame', () => {
    expect(bikesFew(cw(0, 3, 1), 'causeway', 'sg_to_jb', now)).toBe(true);
    expect(bikesFew(cw(2, 3, 1), 'causeway', 'sg_to_jb', now)).toBe(false);
  });
  it('bikeSum: the total, or null when not every camera is fresh', () => {
    expect(bikeSum(cw(1, 3, 1), 'causeway', 'sg_to_jb', now)).toBe(5);
    expect(bikeSum(cw(0, 0, 0, old), 'causeway', 'sg_to_jb', now)).toBeNull();
  });
  it('not judged without every camera fresh, or for the other way', () => {
    expect(bikesFew(cw(0, 0, 0, old), 'causeway', 'sg_to_jb', now)).toBe(false);
    expect(bikesFew({ '2701': { jb: [0, t] } }, 'causeway', 'sg_to_jb', now)).toBe(false);
    expect(bikesFew(cw(0, 0, 0), 'causeway', 'jb_to_sg', now)).toBe(false);
    expect(bikesFew(null, 'causeway', 'sg_to_jb', now)).toBe(false);
  });
});

describe('motorbike jam time follows the bikes on camera', () => {
  it('with bikes nearly absent, the jam minutes are scaled like the rest of the checkpoint', () => {
    const e = estimateDrive({ ...base, mode: 'moto', jams: { sg: 2, jb: 0 }, bikesFew: true });
    expect(e.stages.sg).toBeCloseTo((0.6 * 3.5 + 4 * 45 * 0.6) / 5, 5);
  });
  it('a car is not changed by it', () => {
    const a = estimateDrive({ ...base, jams: { sg: 2, jb: 0 } }), b = estimateDrive({ ...base, jams: { sg: 2, jb: 0 }, bikesFew: true });
    expect(b.stages.sg).toBe(a.stages.sg);
  });
});

describe('queueLine (v1.6.0)', () => {
  it('names the bridge first', () => expect(queueLine('jb_to_sg', null, 0.84)).toEqual({ where: 'bridge', km: 0.8 }));
  it('names the road into the SG checkpoint when the bridge is clear', () => expect(queueLine('sg_to_jb', 0.6, 0.1)).toEqual({ where: 'road', km: 0.6 }));
  it('has no road reading coming into Singapore', () => expect(queueLine('jb_to_sg', 0.9, null)).toBeNull());
  it('stays quiet under 0.3 km', () => expect(queueLine('sg_to_jb', 0.2, 0.2)).toBeNull());
});

describe('bridgeKmNow', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const adv = (ageMin: number) => ({ bridges: { at: new Date(now - ageMin * 60_000).toISOString(), causeway_jb_to_sg_km: 0.84 } }) as never;
  it('reads the crawl km while fresh', () => expect(bridgeKmNow(adv(5), 'causeway', 'jb_to_sg', now)).toBe(0.84));
  it('drops it after 10 minutes', () => expect(bridgeKmNow(adv(11), 'causeway', 'jb_to_sg', now)).toBeNull());
});

describe('road readings: the flow factor (v1.6.6)', () => {
  const back: DriveInputs = { ...base, direction: 'jb_to_sg', roadNow: null };
  const sl: DriveInputs = { ...base, crossing: 'second_link', roadNow: 27 };
  it("no flow gives exactly today's estimate", () => {
    for (const i of [base, back, sl, { ...base, mode: 'moto' as const, jams: { sg: 2 as const, jb: 0 as const } }]) {
      expect(estimateDrive({ ...i, flow: null })).toEqual(estimateDrive(i));
    }
  });
  it('a factor over 1 raises its part and marks the time live', () => {
    const e = estimateDrive({ ...sl, flow: { jb: 2 } });
    expect(e.stages.jb).toBeGreaterThan(estimateDrive(sl).stages.jb);
    expect(e.live).toContain('flow');
  });
  it('a factor under 1 lowers its part', () => {
    expect(estimateDrive({ ...sl, flow: { bridge: 0.6 } }).stages.bridge).toBeLessThan(estimateDrive(sl).stages.bridge);
  });
  it('a 20-minute-old reading counts for nothing', () => {
    const e = estimateDrive({ ...sl, flow: { jb: 2 }, ages: { flow: 20 } });
    expect(e.stages).toEqual(estimateDrive(sl).stages);
    expect(e.live).not.toContain('flow');
  });
  it('flow is one vote however many parts it covers', () => {
    const u = estimateDrive(back).stages.bridge;
    // alone: no agreement, the usual keeps weight 1
    expect(estimateDrive({ ...back, flow: { sg: 2, bridge: 2, jb: 2 } }).stages.bridge).toBeCloseTo((u + 2 * u * 2) / 3, 5);
    // with a second busier reading (people sharing): the usual counts half
    expect(estimateDrive({ ...back, flow: { sg: 2, bridge: 2, jb: 2 }, crowd: 2, crowdN: 15 }).stages.bridge).toBeCloseTo((0.5 * u + 2 * u * 2) / 2.5, 5);
  });
  it('a clear approach on the map treats an LTA reported jam as only likely', () => {
    const clear = { jb: 0.8 };
    expect(estimateDrive({ ...base, jams: { sg: 0, jb: 2 }, flow: clear }).stages.jb)
      .toBeCloseTo(estimateDrive({ ...base, jams: { sg: 0, jb: 1 }, flow: clear }).stages.jb, 5);
    const busy = { jb: 1.2 };
    expect(estimateDrive({ ...base, jams: { sg: 0, jb: 2 }, flow: busy }).stages.jb)
      .toBeGreaterThan(estimateDrive({ ...base, jams: { sg: 0, jb: 1 }, flow: busy }).stages.jb);
  });
  it('motorbikes: the factor part is scaled like the other readings', () => {
    const car = estimateDrive({ ...sl, flow: { jb: 2 } }).stages.jb;
    expect(estimateDrive({ ...sl, mode: 'moto', flow: { jb: 2 } }).stages.jb).toBeCloseTo(car * 0.6, 5);
  });
});

describe('queue length from the camera and the traffic maps (v1.6.14)', () => {
  const back: DriveInputs = { ...base, direction: 'jb_to_sg', roadNow: null };
  const sum = (i: DriveInputs) => { const e = estimateDrive(i); return e.road + e.checkpoints; };
  it("no queue reading gives exactly today's estimate", () => {
    for (const i of [base, back, { ...back, mode: 'moto' as const }, { ...back, cams: { bridge: 1.2 }, jbKmh: [8, 14] as [number, number], bridge: [9, 6] as [number, number] }]) {
      expect(estimateDrive({ ...i, queue: null, camQueue: null })).toEqual(estimateDrive(i));
      expect(estimateDrive({ ...i, queue: { before: 10, bridge: 15 }, camQueue: 15, ages: { queue: 20, camQueue: 20 } }).stages).toEqual(estimateDrive(i).stages);
    }
  });
  it('switched off, the totals are those of v1.6.13', () => {
    const i: DriveInputs = { ...back, F: 2.5, slowKmLocal: null, jbKmh: [8, 14], bridge: [9, 6], cams: { bridge: 1.2 }, sgShare: 0.4 };
    expect(sum(i)).toBeCloseTo(59.672, 2);
    expect(sum({ ...i, mode: 'moto' })).toBeCloseTo(38.903, 2);
    expect(sum({ crossing: 'second_link', direction: 'sg_to_jb', mode: 'car', F: 2, roadNow: 30, slowKmLocal: 1, jbKmh: null, bridge: null, jams: { sg: 0, jb: 2 }, ttParts: { bridge: 6 }, ttDelay: 9 })).toBeCloseTo(61.32, 2);
  });
  it('the maps are used one way only: a measured queue replaces the slower-than-usual factor of its parts', () => {
    const q = { ...back, queue: { before: null, bridge: 12 } };
    expect(estimateDrive({ ...q, flow: { sg: 2, bridge: 2 } }).stages).toEqual(estimateDrive(q).stages);
    expect(estimateDrive({ ...q, flow: { jb: 2 } }).stages.jb).toBeGreaterThan(estimateDrive(q).stages.jb);
  });
  it('an LTA reported jam comes back gradually as the measured queue grows from 1 to 3 minutes', () => {
    const at = (bridge: number) => sum({ ...base, crossing: 'second_link', roadNow: 27, F: 2, jams: { sg: 0, jb: 2 }, queue: { bridge } });
    expect(at(1.01) - at(0.99)).toBeLessThan(0.5);
    expect(at(2)).toBeGreaterThan(at(1));
    expect(at(3)).toBeGreaterThan(at(2));
  });
  it("the measured queue, not the slower-than-usual factor, decides whether LTA's report stands", () => {
    const sl: DriveInputs = { ...base, crossing: 'second_link', roadNow: 27, F: 2, jams: { sg: 0, jb: 2 }, queue: { bridge: 15 } };
    expect(estimateDrive({ ...sl, flow: { jb: 1 } }).stages).toEqual(estimateDrive(sl).stages);
    const cw: DriveInputs = { ...back, F: 1.5, jams: { sg: 2, jb: 0 }, queue: { bridge: 20 } };
    expect(estimateDrive({ ...cw, flow: { sg: 1 } }).stages).toEqual(estimateDrive(cw).stages);
  });
  it('the time does not jump when the last queue reading reaches 20 minutes', () => {
    const cases: DriveInputs[] = [
      { ...back, F: 2.5, jbKmh: [4, 14], bridge: [12, 6], queue: { before: 0, bridge: 0 } },
      { ...base, crossing: 'second_link', roadNow: 27, F: 2, jams: { sg: 0, jb: 2 }, queue: { bridge: 0 } },
      { ...back, F: 2, jams: { sg: 2, jb: 0 }, camQueue: 15 },
      // a long camera queue going stale beside maps that are fresh and clear
      { ...back, F: 2, jams: { sg: 2, jb: 0 }, camQueue: 15, queue: { bridge: 0 } },
    ];
    for (const [n, i] of cases.entries()) {
      const at = (a: number) => sum({ ...i, ages: { queue: n === 3 ? 0 : a, camQueue: a } });
      expect(Math.abs(at(19.95) - at(20)), `case ${n}`).toBeLessThan(0.6);
    }
  });
  it('a queue counts on a holiday and with all of the usual on one side', () => {
    for (const extra of [{ holiday: 1.3 }, { sgShare: 0 }, { sgShare: 1 }]) {
      const d = sum({ ...back, ...extra, queue: { bridge: 20 } }) - sum({ ...back, ...extra, queue: { bridge: 0 } });
      expect(d).toBeCloseTo(24 * 3 / 4, 1);
    }
  });
  it('a full bridge adds its minutes to the bridge and a fifth to the checkpoint after it, not to the other side', () => {
    const e = estimateDrive({ ...back, queue: { bridge: 20 } }), q = estimateDrive(back);
    // the usual (weight 1) and the maps (3): at the quiet hour both start from the same quiet time
    expect(e.stages.bridge - q.stages.bridge).toBeCloseTo(20 * 3 / 4, 5);
    expect(e.stages.sg - q.stages.sg).toBeCloseTo(4 * 3 / 4, 5);
    expect(e.stages.jb).toBeCloseTo(q.stages.jb, 5);
    expect(e.live).toEqual(['flow']);
  });
  it('a queue before the first checkpoint counts there', () => {
    const e = estimateDrive({ ...back, queue: { before: 10 } }), q = estimateDrive(back);
    expect(e.stages.jb - q.stages.jb).toBeCloseTo(12 * 3 / 4, 5);
    expect(e.stages.bridge).toBeCloseTo(q.stages.bridge, 5);
    const out = estimateDrive({ ...base, crossing: 'second_link', roadNow: 27, queue: { bridge: 10 } }), q2 = estimateDrive({ ...base, crossing: 'second_link', roadNow: 27 });
    expect(out.stages.jb).toBeGreaterThan(q2.stages.jb);
    expect(out.stages.sg).toBeCloseTo(q2.stages.sg, 5);
  });
  it('v1.8.0: before the SG checkpoint LTA and the maps see one queue, so the longer counts, not both', () => {
    // twice LTA's free-flow time of 9: the road already runs 10 minutes over its quiet 10
    const lta = { ...base, roadNow: 18 }, over = 10;
    const sg = (i: DriveInputs, before: number) => estimateDrive({ ...i, queue: { before } }).stages.sg - estimateDrive({ ...i, queue: { before: 0 } }).stages.sg;
    // only what LTA does not have, and the checkpoint's own fifth on top of the whole queue
    expect(sg(lta, over)).toBeCloseTo(over * 0.2 * 3 / 4, 5);
    expect(sg(lta, 24)).toBeCloseTo((24 * 1.2 - over) * 3 / 4, 5);
    expect(sg(base, 24)).toBeCloseTo(24 * 1.2 * 3 / 4, 5); // a free road takes nothing off
    expect(sg({ ...base, roadNow: null, slowKmLocal: null }, 24)).toBeCloseTo(24 * 1.2 * 3 / 4, 5);
    // LTA's reading 15 minutes old is half as sure, and takes half off
    expect(sg({ ...lta, ages: { road: 15 } }, 24)).toBeCloseTo((24 * 1.2 - over / 2) * 3 / 4, 5);
    // slow local roads into the checkpoint are the same queue too
    expect(sg({ ...base, slowKmLocal: 1 }, 24)).toBeCloseTo((24 * 1.2 - 6) * 3 / 4, 5);
  });
  it('v1.8.0: more delay on LTA\'s road never makes the trip shorter either', () => {
    for (const mode of ['car', 'moto'] as const) for (const before of [5, 24, 30]) for (const F of [1, 3]) {
      let last = 0;
      for (const roadNow of [9, 12, 18, 27, 36]) { const x = sum({ ...base, mode, F, roadNow, queue: { before, bridge: 10 } }); expect(x, `${mode} ${before} ${roadNow}`).toBeGreaterThanOrEqual(last - 1e-9); last = x; }
      last = 0;
      for (const slowKmLocal of [0, 0.5, 1, 2, 3]) { const x = sum({ ...base, mode, F, slowKmLocal, queue: { before, bridge: 10 } }); expect(x).toBeGreaterThanOrEqual(last - 1e-9); last = x; }
    }
  });
  it('v1.8.0: longer queues never make the trip shorter, and coming to Singapore nothing is taken off', () => {
    for (const roadNow of [9, 14, 20, 45]) {
      let last = 0;
      for (const before of [0, 5, 10, 20, 30]) { const x = sum({ ...base, roadNow, F: 2, jams: { sg: 2, jb: 0 }, queue: { before, bridge: 5 } }); expect(x).toBeGreaterThanOrEqual(last - 1e-9); last = x; }
    }
    expect(estimateDrive({ ...back, jbKmh: [4, 14], queue: { before: 10 } }).stages.jb).toBeGreaterThan(estimateDrive({ ...back, jbKmh: [4, 14], queue: { before: 0 } }).stages.jb + 5);
  });
  it('an empty road pulls down an hour that is usually busy for buses', () => {
    const night = { ...back, F: 4 };
    expect(sum({ ...night, queue: { before: 0, bridge: 0 }, camQueue: 0 })).toBeLessThan(0.7 * sum(night));
  });
  it('an empty bridge on the camera says nothing about the Johor side', () => {
    const night = { ...back, F: 4 };
    expect(estimateDrive({ ...night, camQueue: 0 }).stages.jb).toBeCloseTo(estimateDrive(night).stages.jb, 5);
  });
  it('the camera counts once: its length replaces its share of the usual, and shows as the cameras', () => {
    const e = estimateDrive({ ...back, camQueue: 15 });
    expect(estimateDrive({ ...back, camQueue: 15, cams: { bridge: 1 } }).stages).toEqual(e.stages);
    expect(e.live).toEqual(['cams']);
    expect(e.reasons.map((r) => r.k)).toEqual(['cams']);
    expect(e.reasons[0]!.add).toBeGreaterThan(8);
  });
  it('buses count a quarter as much once the queue itself is measured', () => {
    const buses = { jbKmh: [4, 14] as [number, number], bridge: [12, 6] as [number, number] };
    const before = sum({ ...back, ...buses }) - sum(back);
    const after = sum({ ...back, ...buses, queue: { before: 0, bridge: 0 } }) - sum({ ...back, queue: { before: 0, bridge: 0 } });
    expect(after).toBeGreaterThan(0);
    expect(after).toBeLessThan(before / 4);
  });
  it('an LTA reported jam counts as likely where no queue is seen, and fully where one is', () => {
    const sl: DriveInputs = { ...base, crossing: 'second_link', roadNow: 27 };
    const at = (lvl: 1 | 2, bridge: number | null) => estimateDrive({ ...sl, jams: { sg: 0, jb: lvl }, queue: { bridge } }).stages.jb;
    expect(at(2, 0)).toBeCloseTo(at(1, 0), 5);
    expect(at(2, 8)).toBeGreaterThan(at(1, 8));
    expect(at(2, null)).toBeGreaterThan(at(1, null));
    // the camera sees a queue the maps do not: the report stands
    const cw = (lvl: 1 | 2) => estimateDrive({ ...back, jams: { sg: lvl, jb: 0 }, queue: { bridge: 0 }, camQueue: 10 }).stages.sg;
    expect(cw(2)).toBeGreaterThan(cw(1));
  });
  it('motorbikes: scaled like the rest', () => {
    const car = estimateDrive({ ...back, queue: { bridge: 20 } }).stages.bridge;
    expect(estimateDrive({ ...back, mode: 'moto', queue: { bridge: 20 } }).stages.bridge).toBeCloseTo(car * 0.8, 5);
  });
  it('never more than 30 minutes for one stretch, and a broken reading counts for nothing', () => {
    expect(estimateDrive({ ...back, queue: { bridge: 90 } }).stages).toEqual(estimateDrive({ ...back, queue: { bridge: 30 } }).stages);
    expect(estimateDrive({ ...back, queue: { before: NaN, bridge: -3 }, camQueue: NaN })).toEqual(estimateDrive(back));
  });
});

describe('long queues told honestly (v2.2.0)', () => {
  const base: DriveInputs = { crossing: 'causeway', direction: 'sg_to_jb', mode: 'car', F: 1.5, roadNow: null, slowKmLocal: null, jbKmh: null, bridge: null, long: true };
  const sl: DriveInputs = { ...base, crossing: 'second_link' };
  const sum = (i: DriveInputs) => { const e = estimateDrive(i); return e.road + e.checkpoints; };
  const PARTS = ['sg', 'bridge', 'jb'] as const;

  it('has no ceiling: more queue is always more time', () => {
    for (const mode of ['car', 'moto'] as const) for (const jams of [null, { sg: 2, jb: 2 } as const]) {
      let last = 0;
      for (const q of [0, 10, 30, 45, 70, 110, 160]) { const x = sum({ ...base, mode, jams, queue: { before: q, bridge: q / 2 } }); expect(x, `${mode} ${q}`).toBeGreaterThan(last); last = x; }
    }
    // as it was without the switch
    expect(sum({ ...base, long: false, queue: { before: 30, bridge: 30 } })).toBe(sum({ ...base, long: false, queue: { before: 90, bridge: 90 } }));
  });
  it("agrees with ICA's notices: two hours with the way full to BKE Exit 10A, three with the Second Link full onto the AYE", () => {
    const woodlands = { ...base, open: true, queue: { before: 1.8 * 25, bridge: 1.68 * 25 } }, tuas = { ...sl, open: true, queue: { before: 1.46 * 25, bridge: 4.67 * 25 } };
    expect(sum(woodlands)).toBeGreaterThan(105); expect(sum({ ...woodlands, jams: { sg: 2, jb: 2 } })).toBeGreaterThan(125);
    expect(sum({ ...woodlands, jams: { sg: 2, jb: 2 } })).toBeLessThan(150);
    expect(sum(tuas)).toBeGreaterThan(165); expect(sum(tuas)).toBeLessThan(215);
  });
  it('a jam LTA reports never pulls a part under the queue measured there', () => {
    const q = { before: 80, bridge: 10 };
    for (const sg of [1, 2] as const) expect(estimateDrive({ ...base, queue: q, jams: { sg, jb: 0 } }).stages.sg).toBeGreaterThanOrEqual(estimateDrive({ ...base, queue: q }).stages.sg);
    expect(estimateDrive({ ...base, queue: { before: 5, bridge: 0 }, jams: { sg: 2, jb: 0 } }).stages.sg).toBeGreaterThan(estimateDrive({ ...base, queue: { before: 5, bridge: 0 } }).stages.sg); // a short one: as before, upwards
  });
  it("a jam LTA reports gives motorbikes their own share of the measured queue, not the cars'", () => {
    // queues longer than the jam time itself: the report pulls towards the queue, which is shorter for a motorbike
    for (const before of [60, 80, 136]) for (const sg of [1, 2] as const) {
      const rise = (mode: 'car' | 'moto') => {
        const q: DriveInputs = { ...base, mode, queue: { before, bridge: 42 } };
        return estimateDrive({ ...q, jams: { sg, jb: 0 } }).stages.sg - estimateDrive(q).stages.sg;
      };
      expect(rise('moto'), `${before} min, level ${sg}`).toBeGreaterThan(0);
      expect(rise('moto'), `${before} min, level ${sg}`).toBeLessThan(rise('car'));
    }
  });
  it('the usual counts half where the queue is measured: a bad usual hour with no queue comes down further', () => {
    const night = { ...base, F: 4, queue: { before: 0, bridge: 0 } };
    expect(sum(night)).toBeLessThan(sum({ ...night, long: false }) - 5);
  });
  it('an open queue only ever raises a part, and the estimate says it is open', () => {
    for (const mode of ['car', 'moto'] as const) for (const F of [1, 2, 4]) for (const jams of [null, { sg: 2, jb: 2 } as const]) for (const before of [5, 20, 40]) {
      const i: DriveInputs = { ...base, mode, F, jams, roadNow: 14, bridge: [5, 2], queue: { before, bridge: 3 } };
      const open = estimateDrive({ ...i, open: true }), shut = estimateDrive(i), none = estimateDrive({ ...i, queue: null });
      expect(open.road).toBeCloseTo(Math.max(shut.road, none.road));
      for (const p of PARTS) expect(open.stages[p]).toBeCloseTo(Math.max(shut.stages[p], none.stages[p]));
      expect(open.open).toBe(true); expect(shut.open).toBe(false);
      expect(open.lo).toBeLessThanOrEqual(open.road + open.checkpoints);
    }
  });
  it('is not open without the switch, or when the reading is gone', () => {
    const i: DriveInputs = { ...base, open: true, queue: { before: 20, bridge: 3 } };
    expect(estimateDrive({ ...i, long: false }).open).toBe(false);
    expect(estimateDrive({ ...i, ages: { queue: 20 } }).open).toBe(false);
    expect(estimateDrive({ ...i, queue: { before: null, bridge: 3 } }).open).toBe(false);
  });
  it('few motorbikes in the cameras: the queue is the cars\', so their time is not "or more"', () => {
    const i: DriveInputs = { ...base, mode: 'moto', open: true, queue: { before: 20, bridge: 3 } };
    expect(estimateDrive(i).open).toBe(true); expect(estimateDrive({ ...i, bikesFew: true }).open).toBe(false); expect(estimateDrive({ ...i, mode: 'car', bikesFew: true }).open).toBe(true);
  });
  it('does not jump as the last reading of the queue fades out', () => {
    for (const extra of [{ open: true }, { open: false }]) for (const jams of [null, { sg: 2, jb: 2 } as const]) {
      const at = (a: number) => sum({ ...base, F: 3, jams, ...extra, queue: { before: 60, bridge: 20 }, ages: { queue: a } });
      expect(Math.abs(at(19.99) - at(20))).toBeLessThan(0.5); // steep near the end, but no step
      expect(Math.abs(at(10.01) - at(10))).toBeLessThan(0.5);
    }
  });
  it('the range is narrow when the sources agree, wide where they do not, and never without the number', () => {
    const same = { ...base, F: 1, roadNow: 9, queue: { before: 0, bridge: 0 } }, a = estimateDrive(same), old = estimateDrive({ ...same, long: false });
    expect(a.hi - a.lo).toBeLessThan(old.hi - old.lo);
    // LTA says jammed, the maps say clear: wider above than below
    const b = estimateDrive({ ...base, F: 1, queue: { before: 2, bridge: 0 }, jams: { sg: 2, jb: 0 } }), t = b.road + b.checkpoints;
    expect((b.hi - b.lo) / t).toBeGreaterThan((a.hi - a.lo) / (a.road + a.checkpoints) + 0.15);
    expect(b.hi - t).toBeGreaterThan(t - b.lo);
    // nothing live: as wide as before
    const quiet = estimateDrive({ ...base, queue: null }), was = estimateDrive({ ...base, queue: null, long: false });
    expect([quiet.lo, quiet.hi]).toEqual([was.lo, was.hi]);
  });
  it('without the switch nothing changes, whatever else is set', () => {
    const i: DriveInputs = { ...base, long: undefined, F: 2, roadNow: 14, jams: { sg: 2, jb: 0 }, queue: { before: 22, bridge: 9 } };
    expect(estimateDrive({ ...i, open: true, long: false })).toEqual(estimateDrive(i));
    expect(rangeOf(50, 0.8)).toEqual([44, 62]);
  });
});
