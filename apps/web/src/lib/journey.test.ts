import { describe, expect, it } from 'vitest';
import { usualTotal } from './journey';
import type { JourneyLive } from './types';

describe('usualTotal', () => {
  it('a route not running now still gets its usual minutes from the parts the server worked out', () => {
    const j: JourneyLive = [null, 'l', 0, [26, 50, 15, 15, 8, 2, 19], 'btetete', { t: 'not_running' }];
    expect(usualTotal(j)).toBe(135);
  });
  it('null when the route is running (the live total is shown instead) or there are no parts', () => {
    expect(usualTotal([80, 'm', 3, [40, 40], 'tt', null])).toBeNull();
    expect(usualTotal([null, 'l', 0, [], '', { t: 'not_running' }])).toBeNull();
    expect(usualTotal(undefined)).toBeNull();
  });
});
