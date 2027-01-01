// Figures for the tests and the pictures: the hours of the approved drawings (24 Dec 2026 to 1 Jan 2027), and made-up ones for the rest.
import type { Guides, Hours } from './figures';

export const WORK_JB: Hours = [25, 21, 23, 25, 23, 23, 23, 30, 48, 74, 86, 79, 65, 37, 35, 43, 44, 64, 69, 92, 87, 78, 82, 55];
export const OFF_JB: Hours = [24, 22, 24, 25, 23, 24, 24, 51, 66, 85, 67, 67, 58, 52, 56, 41, 34, 27, 28, 33, 39, 35, 35, 33];
export const WORK_SG: Hours = [33, 26, 25, 27, 40, 74, 120, 98, 78, 52, 53, 52, 60, 51, 52, 47, 61, 54, 49, 49, 43, 30, 31, 32];
export const OFF_SG: Hours = [38, 26, 28, 26, 26, 42, 57, 41, 40, 33, 27, 33, 46, 46, 65, 47, 61, 61, 64, 62, 80, 78, 64, 39];
export const MOTO_WORK_JB: Hours = [18, 15, 17, 18, 17, 17, 17, 21, 35, 55, 65, 58, 55, 26, 26, 31, 32, 45, 49, 61, 64, 58, 56, 37];
export const MOTO_OFF_JB: Hours = [18, 16, 17, 18, 17, 17, 17, 42, 43, 56, 44, 44, 39, 34, 37, 28, 24, 19, 20, 24, 30, 24, 24, 23];
export const MOTO_WORK_SG: Hours = [24, 19, 18, 19, 28, 49, 80, 65, 52, 36, 36, 37, 41, 36, 37, 33, 42, 38, 34, 34, 29, 21, 22, 22];
export const MOTO_OFF_SG: Hours = [25, 19, 20, 19, 19, 28, 37, 27, 27, 23, 19, 22, 31, 30, 42, 31, 40, 40, 42, 41, 52, 52, 44, 27];

const scale = (h: Hours, k: number, add = 0): Hours => h.map((v) => (v === null ? null : Math.round(v * k + add)));
const pair = (work: Hours, off: Hours) => ({ work, off });
/** busier hours gain more at Tuas, quiet hours lose a little, as in the record */
const tuas = (h: Hours): Hours => h.map((v) => (v === null ? null : Math.round(v > 50 ? v * 0.73 : v + 8)));

/** 1 January 2027, 9.41 pm in Singapore */
export const SAMPLE_AT = Date.UTC(2027, 0, 1, 13, 41) / 1000;
export const SAMPLE: Guides = {
  at: SAMPLE_AT, from: '2026-12-24', to: '2026-12-31', days: { work: 5, off: 3 },
  now: {
    causeway_sg_to_jb: { car: 39, moto: 27, bus: 53, walk: 50 }, causeway_jb_to_sg: { car: 69, moto: 46, bus: 96, walk: 97 },
    second_link_sg_to_jb: { car: 38, moto: 27, bus: 41 }, second_link_jb_to_sg: { car: 82, moto: 56, bus: 86 },
  },
  usual: {
    causeway_sg_to_jb: { car: pair(WORK_JB, OFF_JB), moto: pair(MOTO_WORK_JB, MOTO_OFF_JB), bus: pair(scale(WORK_JB, 0.9, 20), scale(OFF_JB, 0.9, 20)), walk: pair(scale(WORK_JB, 0.5, 32), scale(OFF_JB, 0.5, 32)) },
    causeway_jb_to_sg: { car: pair(WORK_SG, OFF_SG), moto: pair(MOTO_WORK_SG, MOTO_OFF_SG), bus: pair(scale(WORK_SG, 0.9, 22), scale(OFF_SG, 0.9, 22)), walk: pair(scale(WORK_SG, 0.5, 34), scale(OFF_SG, 0.5, 34)) },
    second_link_sg_to_jb: { car: pair(tuas(WORK_JB), tuas(OFF_JB)), moto: pair(tuas(MOTO_WORK_JB), tuas(MOTO_OFF_JB)), bus: pair(scale(WORK_JB, 0.6, 24), scale(OFF_JB, 0.6, 24)) },
    second_link_jb_to_sg: { car: pair(tuas(WORK_SG), tuas(OFF_SG)), moto: pair(tuas(MOTO_WORK_SG), tuas(MOTO_OFF_SG)), bus: pair(scale(WORK_SG, 0.7, 24), scale(OFF_SG, 0.7, 24)) },
  },
};
