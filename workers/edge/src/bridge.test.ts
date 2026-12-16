import { describe, expect, it } from 'vitest';
import { bridgeMinutes, type BridgeRow } from './bridge';

const NOW = 1_800_000_000_000;
const on = { lat: 1.455, lng: 103.768 }; // middle of the Causeway
const row = (code: string, service: string, etaMin: number, pos: { lat: number; lng: number } | null = on): BridgeRow =>
  ({ code, service, at: NOW + etaMin * 60_000, lat: pos?.lat ?? null, lng: pos?.lng ?? null });

describe('bridgeMinutes', () => {
  it('takes the median ETA of buses on the bridge, per direction', () => {
    const r = bridgeMinutes([
      row('46211', '170', 4), row('46211', '160', 8, { lat: 1.456, lng: 103.769 }), row('46211', '170X', 6, { lat: 1.457, lng: 103.77 }),
      row('46109', '950', 3, { lat: 1.452, lng: 103.766 }),
    ], NOW);
    expect(r).toEqual({ sg_jb: 6, jb_sg: 3 });
  });

  it('ignores buses off the bridge and leaves a direction out when it has none', () => {
    expect(bridgeMinutes([row('46211', '170', 4, { lat: 1.43, lng: 103.77 }), row('46109', '160', 5, null)], NOW)).toEqual({});
  });

  it('counts a loop bus seen at both bays once, in the direction it reaches soonest', () => {
    const r = bridgeMinutes([row('46211', '950', 12), row('46109', '950', 2)], NOW);
    expect(r).toEqual({ jb_sg: 2 });
  });

  it('never returns minutes below 1', () => {
    expect(bridgeMinutes([row('46211', '170', 0.1)], NOW)).toEqual({ sg_jb: 1 });
  });

  it('counts a loop bus once even when the two stop queries report slightly different positions', () => {
    const r = bridgeMinutes([row('46211', '950', 12, { lat: 1.4551, lng: 103.7681 }), row('46109', '950', 2, { lat: 1.4553, lng: 103.7683 })], NOW);
    expect(r).toEqual({ jb_sg: 2 });
  });

  it('ignores ETAs above 20 min: no bus already on the bridge needs that long to reach the bay', () => {
    expect(bridgeMinutes([row('46211', '170', 4), row('46211', '160', 35, { lat: 1.452, lng: 103.766 })], NOW)).toEqual({ sg_jb: 4 });
  });
});
