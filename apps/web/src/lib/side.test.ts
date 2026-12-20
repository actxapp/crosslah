import { describe, expect, it } from 'vitest';
import { BORDER, nearAny, sideOf } from './side';

const SG: [string, number, number][] = [
  ['Woodlands Int', 1.43664, 103.7858], ['Kranji MRT', 1.42517, 103.76197], ['Tuas Link MRT', 1.34088, 103.63712],
  ['Tuas Checkpoint', 1.34784, 103.63561], ['Woodlands Checkpoint', 1.44521, 103.76825], ['Changi Airport', 1.355802, 103.988541],
  ['Pulau Ubin', 1.4044, 103.9625], ['Pulau Tekong', 1.405, 104.053], ['Marina Square', 1.2913, 103.8576], ['Sembawang Park', 1.4627, 103.8366],
  ['Punggol Point', 1.4198, 103.9097], ['Coney Island', 1.4094, 103.9216], ['Pasir Ris Park', 1.3817, 103.9562],
];
const MY: [string, number, number][] = [
  ['JB Sentral', 1.46296, 103.76428], ['JB CIQ', 1.46466, 103.76617], ['Larkin', 1.49571, 103.74262], ['KSAB', 1.37677, 103.59834],
  ['Forest City', 1.3425, 103.5925], ['Pasir Gudang', 1.47, 103.9], ['Pengerang', 1.365, 104.11], ['Pontian', 1.486833, 103.388695],
  ['Gelang Patah', 1.44674, 103.58964], ['Kluang', 2.03, 103.32],
  ['Johor Port, Pasir Gudang', 1.437, 103.905], ['Tanjung Pengelih', 1.367, 104.083], ['Stulang Laut', 1.4715, 103.7855],
];

describe('sideOf', () => {
  it.each(SG)('%s is Singapore', (_, lat, lng) => expect(sideOf(lat, lng, 20)).toBe('sg'));
  it.each(MY)('%s is Malaysia', (_, lat, lng) => expect(sideOf(lat, lng, 20)).toBe('my'));
  it('is unsure on the Causeway itself', () => expect(sideOf(1.4535, 103.7685, 10)).toBeNull());
  it('is unsure on the Second Link', () => expect(sideOf(1.35418, 103.62832, 10)).toBeNull());
  it('is unsure when the fix is worse than 1 km', () => expect(sideOf(1.2913, 103.8576, 1500)).toBeNull());
  it('is unsure when the fix is less precise than the distance to the border', () => {
    expect(sideOf(1.46296, 103.76428, 50)).toBe('my'); // JB Sentral, about 1 km from the line
    expect(sideOf(1.46296, 103.76428, 990)).toBeNull();
  });
  it('says nothing outside Singapore and Johor', () => {
    expect(sideOf(1.13, 104.05, 20)).toBeNull(); // Batam
    expect(sideOf(3.14, 101.69, 20)).toBeNull(); // KL
  });
  it('rejects nonsense', () => {
    expect(sideOf(Number.NaN, 103.8, 10)).toBeNull();
    expect(sideOf(1.3, 103.8, Number.NaN)).toBeNull();
  });
  it('near a checkpoint, by distance', () => {
    const ck: [number, number][] = [[1.44521, 103.76825]]; // Woodlands Checkpoint
    expect(nearAny(1.4452, 103.7682, ck, 700)).toBe(true);
    expect(nearAny(1.43664, 103.7858, ck, 700)).toBe(false); // Woodlands Int, about 2 km
  });
  it('the line runs west to east', () => {
    expect(BORDER.length).toBeGreaterThanOrEqual(20);
    expect(BORDER[0][0]).toBeLessThan(BORDER[BORDER.length - 1][0]);
  });
});
