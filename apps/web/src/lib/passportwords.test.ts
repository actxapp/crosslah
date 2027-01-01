import { describe, expect, it } from 'vitest';
import { machineLines } from './passportwords';

const at = new Date('2027-01-01T17:01:00+08:00');
describe('the machine lines of a passport page', () => {
  it('say the same as the page above them', () => {
    expect(machineLines('sg_to_jb', { c: 'causeway', m: 38, lo: 34, hi: 46 }, 'car', at)).toEqual(['SGP<<CAUSEWAY<<JHR<<<<<<<<<<', 'CAR<<38MIN<<34<46<<01JAN<<<<']);
    expect(machineLines('jb_to_sg', { c: 'second_link', m: 324, lo: 291, hi: 391 }, 'moto', at)).toEqual(['JHR<<SECOND<LINK<<SGP<<<<<<<', 'MOTO<<324MIN<<291<391<<01JAN']);
  });
  it('no time, no numbers; every line is 28 signs, whatever the time', () => {
    expect(machineLines('sg_to_jb', { c: 'causeway', m: null, lo: null, hi: null }, 'bus', at)[1]).toBe('BUS<<01JAN<<<<<<<<<<<<<<<<<<');
    expect(machineLines('sg_to_jb', { c: 'causeway', m: 40, lo: null, hi: null }, 'bus', at)[1]).toBe('BUS<<40MIN<<01JAN<<<<<<<<<<<');
    for (const m of [0, 9, 99, 400, 1234]) for (const l of machineLines('sg_to_jb', { c: 'second_link', m, lo: m, hi: m * 2 }, 'walk', at)) expect(l).toMatch(/^[A-Z0-9<]{28}$/);
  });
  it('the day is the day in Singapore', () => {
    expect(machineLines('sg_to_jb', { c: 'causeway', m: 1, lo: 1, hi: 1 }, 'car', new Date('2026-12-31T16:30:00Z'))[1]).toContain('01JAN');
  });
});
