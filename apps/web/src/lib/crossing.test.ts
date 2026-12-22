import { describe, expect, it } from 'vitest';
import { DICTS } from './i18n';
import { crossingRows, liveLine, tripWhen } from './crossing';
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

describe('estimated crossings', () => {
  const EST: Trip = { ...DEC20, estimated: true, total: 55, stages: [{ kind: 'dep', zone: 'my_bsi_dep', min: 24 }, { kind: 'arr', zone: null, min: 11, est: true }] };
  it('marks the row that was worked out, not seen', () => {
    expect(crossingRows(EST, t, CROSSING_WORDS.en)).toEqual([
      { kind: 'dep', label: 'JB checkpoint (BSI)', min: 24 },
      { kind: 'arr', label: 'Woodlands Checkpoint', min: 11, est: true },
    ]);
  });
});

describe('liveLine', () => {
  const start = Date.parse('2026-12-20T06:41:00Z');
  it('names where the phone last saw you, when, and the minutes so far', () => {
    expect(liveLine({ dir: 'jb_to_sg', crossing: 'causeway', start, kind: 'bridge', zone: 'x', at: start + 36 * 60_000 }, t, 'en', start + 40 * 60_000))
      .toEqual({ place: 'Causeway', time: '3:17 pm', min: 40 });
    expect(liveLine({ dir: 'jb_to_sg', crossing: 'second_link', start, kind: 'dep', zone: 'x', at: start }, t, 'en', start).place).toBe('JB checkpoint (KSAB)');
    expect(liveLine({ dir: 'sg_to_jb', crossing: 'causeway', start, kind: 'dep', zone: 'x', at: start }, t, 'en', start).place).toBe('Woodlands Checkpoint');
    expect(liveLine({ dir: 'sg_to_jb', crossing: 'causeway', start, kind: 'arr', zone: 'x', at: start }, t, 'en', start).place).toBe('JB checkpoint (BSI)');
  });
});
