// The words of the Passport look (v2.0.0). Loaded with that look only.
// Malay, Chinese and Tamil still need a native speaker's eye (follow-up list).
import type { Lang } from './i18n';
import type { Crossing, Direction, Mode } from './types';

export type PassportWords = { time: string; could: string; queue: string; slowest: string; along: string; every: string; live: (c: string) => string };
export const PASSPORT_WORDS: Record<Lang, PassportWords> = {
  en: { time: 'Time to cross', could: 'Could be', queue: 'Queue', slowest: 'Slowest part', along: 'Stamped along the way', every: 'Every way across', live: (c) => `Live picture, ${c}. Open all cameras` },
  ms: { time: 'Masa menyeberang', could: 'Mungkin', queue: 'Beratur', slowest: 'Paling perlahan', along: 'Cop sepanjang jalan', every: 'Semua cara menyeberang', live: (c) => `Gambar langsung, ${c}. Buka semua kamera` },
  zh: { time: '过关时间', could: '可能是', queue: '车龙', slowest: '最慢的一段', along: '沿途盖章', every: '所有过关方式', live: (c) => `${c}实时画面。打开所有摄像头` },
  ta: { time: 'கடக்கும் நேரம்', could: 'இருக்கலாம்', queue: 'வரிசை', slowest: 'மிக மெதுவான பகுதி', along: 'வழி நெடுக முத்திரைகள்', every: 'கடக்கும் எல்லா வழிகளும்', live: (c) => `நேரடிப் படம், ${c}. எல்லாக் கேமராக்களையும் திற` },
};

const LINE = 28;
const ROAD: Record<Crossing, string> = { causeway: 'CAUSEWAY', second_link: 'SECOND<LINK' };
/** The two lines at the foot of a passport page: the same trip in capitals and "<". For the eye only, never read out. */
export function machineLines(dir: Direction, a: { c: Crossing; m: number | null; lo: number | null; hi: number | null }, mode: Mode, at: Date): [string, string] {
  const [from, to] = dir === 'sg_to_jb' ? ['SGP', 'JHR'] : ['JHR', 'SGP'];
  const day = at.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'Asia/Singapore' }).replace(/[^0-9a-z]/gi, '').slice(0, 5).toUpperCase();
  const fill = (s: string) => s.padEnd(LINE, '<').slice(0, LINE);
  return [fill(`${from}<<${ROAD[a.c]}<<${to}`), fill([mode.toUpperCase(), a.m == null ? '' : `${a.m}MIN`, a.m == null || a.lo == null || a.hi == null ? '' : `${a.lo}<${a.hi}`, day].filter(Boolean).join('<<'))];
}
