import { describe, expect, it } from 'vitest';
import { DICTS } from './i18n';
import { crossingRows, tripWhen } from './crossing';
import { CROSSING_WORDS } from './i18n-crossing';
import type { Trip } from '../tracker/trip';

const t = DICTS.en;
const DEC20: Trip = {
  id: 'a', dir: 'jb_to_sg', crossing: 'causeway', start: Date.parse('2026-12-20T06:41:02Z'), end: Date.parse('2026-12-20T07:38:11Z'), total: 57, counted: false,
  stages: [{ kind: 'dep', zone: 'my_bsi_dep', min: 24 }, { kind: 'between', zone: null, min: 12 }, { kind: 'bridge', zone: 'causeway_jb_sg', min: 7 }, { kind: 'arr', zone: 'sg_woodlands_arr', min: 14 }],
};

describe('crossingRows', () => {
  it('names each stage of the 20 Dec trip', () => {
    expect(crossingRows(DEC20, t, CROSSING_WORDS.en)).toEqual([
      { kind: 'dep', label: 'JB checkpoint (BSI)', min: 24 },
      { kind: 'between', label: 'Bus, car and walking in between', min: 12 },
      { kind: 'bridge', label: 'Causeway', min: 7 },
      { kind: 'arr', label: 'Woodlands Checkpoint', min: 14 },
    ]);
  });
  it('names the Second Link checkpoints each way', () => {
    const out = crossingRows({ ...DEC20, crossing: 'second_link', dir: 'sg_to_jb', stages: [{ kind: 'dep', zone: null, min: 10 }, { kind: 'arr', zone: null, min: 9 }] }, t, CROSSING_WORDS.en);
    expect(out.map((r) => r.label)).toEqual(['Tuas Checkpoint', 'JB checkpoint (KSAB)']);
  });
});

describe('tripWhen', () => {
  it('is Singapore time, with the day', () => {
    expect(tripWhen(DEC20, 'en')).toEqual({ day: 'Sun 20 Dec', from: '2:41 pm', to: '3:38 pm' });
  });
});
