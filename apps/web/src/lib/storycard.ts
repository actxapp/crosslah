// The story card: the whole board as a 1080 × 1920 image to share (Instagram story and the rest of the phone's share
// sheet). The published data only, like the logo gauge: the visitor's live TomTom reading is never in it. Made on the phone; nothing uploaded.
// Design: docs/superpowers/specs/2026-12-20-story-card-design.md; the looks (v1.6.8): 2026-12-25-share-looks-design.md.
import type { Dict, Lang } from './i18n';
import type { Crossing, Direction } from './types';
import { gaugeAngle } from './gauge';
import type { Level, Lv } from './levels';
import type { FestId } from './festive';
import type { LookId } from './story/looks';
import { drawLook } from './story/looks-draw';
import { toPng } from './story/paint';

export type StoryMode = 'car' | 'moto' | 'bus';
export type StoryCell = { m: number; lo: number | null; hi: number | null; level: Level; /** may be more: "114+" (v2.2.0) */ open?: boolean } | null;
export type StoryInput = {
  now: number;
  lang: Lang;
  /** the logo gauge: the four LTA car estimates together */
  gauge: { ratio: number; level: Lv } | null;
  cells: Record<Direction, Record<Crossing, Record<StoryMode, StoryCell>>>;
};
export type StoryRow = { name: string; level: Level; word: string; cells: StoryCell[] };
export type StoryCar = { c: Crossing; d: Direction; name: string; m: number | null; level: Level; word: string; open: boolean };
export type StoryModel = {
  level: Lv; deg: number; day: string; dayShort: string; clock: string; clock24: string; head: string; line: string; ask: string;
  dirs: { name: string; rows: StoryRow[] }[];
  /** the four car trips, Causeway first, into JB first */
  cars: StoryCar[];
  /** the quickest car trip each way */
  fast: Record<Direction, { crossing: string; m: number; level: Level; word: string; open: boolean } | null>;
  /** lowest to highest minutes over the four trips; true: the highest may be more */
  ranges: Record<'moto' | 'bus', [min: number, max: number, open?: true] | null>;
  words: StoryWords;
  file: string;
};

export const STORY_MODES: StoryMode[] = ['car', 'moto', 'bus'];
const DIRS: Direction[] = ['sg_to_jb', 'jb_to_sg'];
const CROSSINGS: Crossing[] = ['causeway', 'second_link'];
const LOCALE: Record<Lang, string> = { en: 'en-SG', ms: 'ms-MY', zh: 'zh-SG', ta: 'ta-SG' };
const SG = 'Asia/Singapore';

/** The card's own words: they are needed only once the card is drawn, so they live here, out of the first download. */
export type StoryWords = {
  storyNow: string[]; storyAsk: string;
  storyTrip: (crossing: string, dir: string, mode: string) => string;
  storySlowest: (trip: string, m: number) => string;
  storyWorst: (trip: string, m: number, hi: number) => string;
  storyOpen: (trip: string, m: number) => string;
  /** v1.6.8, the looks */
  tag: string; tagShort: string; motoShort: string; flapHead: string; fastJb: string; fastSg: string; carJb: string; carSg: string; intoJb: string; intoSg: string;
  jbShore: string; sgShore: string; rangesLine: (moto: string | null, bus: string | null) => string; motoAny: string; busAny: string;
  stampHead: string; stampNote: string; greet: Record<FestId, string>;
};
export const STORY_WORDS: Record<Lang, StoryWords> = {
  en: {
    storyNow: ['', 'Quiet right now', 'Normal right now', 'Busy right now', 'Jammed right now', 'Very jammed right now'], storyAsk: 'Jam or not? Check first lah!',
    storyTrip: (crossing, dir, mode) => `${crossing} into ${dir === 'sg_to_jb' ? 'JB' : 'Singapore'} by ${mode === 'car' ? 'car' : mode === 'moto' ? 'motorbike' : 'bus'}`,
    storySlowest: (trip, m) => `Slowest: ${trip}, about ${m} min`,
    storyWorst: (trip, m, hi) => `${trip}: about ${m} min, could be up to ${hi} if it gets worse`,
    storyOpen: (trip, m) => `${trip}: ${m} min or more`,
    tag: 'Jam or not? Check first lah!', tagShort: 'Check first lah!', motoShort: 'Moto', flapHead: 'Crossing now',
    fastJb: 'Fastest by car into JB now', fastSg: 'Fastest by car into Singapore', carJb: 'By car into JB now', carSg: 'By car into Singapore', intoJb: 'Into JB', intoSg: 'Into Singapore',
    jbShore: 'Johor Bahru', sgShore: 'Singapore',
    rangesLine: (moto, bus) => ['Car times.', moto ? `Motorbike ${moto} min` : '', bus ? `bus ${bus} min` : ''].filter(Boolean).join(' ').replace(/min bus/, 'min, bus') + (moto || bus ? '.' : ''),
    motoAny: 'Motorbike, either way', busAny: 'Bus, checkpoint to checkpoint',
    stampHead: 'Crossing record', stampNote: 'Stamped by crosslah!, not an official record',
    greet: { christmas: 'Merry Christmas!', newyear: 'Happy New Year!', cny: 'Happy Chinese New Year!', raya: 'Selamat Hari Raya!', deepavali: 'Happy Deepavali!', sg_national: 'Happy National Day, Singapore!', merdeka: 'Selamat Hari Merdeka!' },
  },
  ms: {
    storyNow: ['', 'Lengang sekarang', 'Biasa sekarang', 'Sibuk sekarang', 'Sesak sekarang', 'Sangat sesak sekarang'], storyAsk: 'Sesak atau tidak? Semak dahulu lah!',
    storyTrip: (crossing, dir, mode) => `${crossing} ke ${dir === 'sg_to_jb' ? 'JB' : 'Singapura'} dengan ${mode === 'car' ? 'kereta' : mode === 'moto' ? 'motosikal' : 'bas'}`,
    storySlowest: (trip, m) => `Paling perlahan: ${trip}, kira-kira ${m} min`,
    storyWorst: (trip, m, hi) => `${trip}: kira-kira ${m} min, boleh mencecah ${hi} jika bertambah teruk`,
    storyOpen: (trip, m) => `${trip}: ${m} min atau lebih`,
    tag: 'Sesak atau tidak? Semak dahulu lah!', tagShort: 'Semak dahulu lah!', motoShort: 'Motor', flapHead: 'Melintas sekarang',
    fastJb: 'Paling pantas dengan kereta ke JB', fastSg: 'Paling pantas dengan kereta ke Singapura', carJb: 'Dengan kereta ke JB', carSg: 'Dengan kereta ke Singapura', intoJb: 'Ke JB', intoSg: 'Ke Singapura',
    jbShore: 'Johor Bahru', sgShore: 'Singapura',
    rangesLine: (moto, bus) => ['Masa kereta.', moto ? `Motosikal ${moto} min` : '', bus ? `bas ${bus} min` : ''].filter(Boolean).join(' ').replace(/min bas/, 'min, bas') + (moto || bus ? '.' : ''),
    motoAny: 'Motosikal, kedua-dua arah', busAny: 'Bas, antara pusat pemeriksaan',
    stampHead: 'Rekod lintasan', stampNote: 'Dicop oleh crosslah!, bukan rekod rasmi',
    greet: { christmas: 'Selamat Hari Krismas!', newyear: 'Selamat Tahun Baharu!', cny: 'Selamat Tahun Baharu Cina!', raya: 'Selamat Hari Raya!', deepavali: 'Selamat Hari Deepavali!', sg_national: 'Selamat Hari Kebangsaan, Singapura!', merdeka: 'Selamat Hari Merdeka!' },
  },
  zh: {
    storyNow: ['', '现在畅通', '现在正常', '现在繁忙', '现在拥堵', '现在严重拥堵'], storyAsk: '塞不塞？先查一查！',
    storyTrip: (crossing, dir, mode) => `${mode === 'car' ? '开车' : mode === 'moto' ? '骑摩托车' : '搭巴士'}经${crossing}${dir === 'sg_to_jb' ? '去新山' : '去新加坡'}`,
    storySlowest: (trip, m) => `最慢：${trip}，约 ${m} 分钟`,
    storyWorst: (trip, m, hi) => `${trip}：约 ${m} 分钟，若更塞可能长达 ${hi} 分钟`,
    storyOpen: (trip, m) => `${trip}：${m} 分钟或更久`,
    tag: '塞不塞？先查一查！', tagShort: '先查一查！', motoShort: '摩托', flapHead: '过关现况',
    fastJb: '现在开车去新山最快', fastSg: '开车去新加坡最快', carJb: '现在开车去新山', carSg: '开车去新加坡', intoJb: '去新山', intoSg: '去新加坡',
    jbShore: '新山', sgShore: '新加坡',
    rangesLine: (moto, bus) => '以上为汽车时间。' + [moto ? `摩托车 ${moto} 分钟` : '', bus ? `巴士 ${bus} 分钟` : ''].filter(Boolean).join('，') + (moto || bus ? '。' : ''),
    motoAny: '摩托车，双向', busAny: '巴士，关卡到关卡',
    stampHead: '过关记录', stampNote: 'crosslah! 盖章，非官方记录',
    greet: { christmas: '圣诞快乐！', newyear: '新年快乐！', cny: '新春快乐！', raya: 'Selamat Hari Raya！', deepavali: '屠妖节快乐！', sg_national: '新加坡国庆日快乐！', merdeka: '马来西亚独立日快乐！' },
  },
  ta: {
    storyNow: ['', 'இப்போது அமைதி', 'இப்போது இயல்பு', 'இப்போது பரபரப்பு', 'இப்போது நெரிசல்', 'இப்போது கடும் நெரிசல்'], storyAsk: 'நெரிசலா இல்லையா? முதலில் பாருங்கள்!',
    storyTrip: (crossing, dir, mode) => `${mode === 'car' ? 'காரில்' : mode === 'moto' ? 'மோட்டார் சைக்கிளில்' : 'பேருந்தில்'} ${crossing} வழியாக ${dir === 'sg_to_jb' ? 'JB-க்கு' : 'சிங்கப்பூருக்கு'}`,
    storySlowest: (trip, m) => `மிக மெதுவானது: ${trip}, சுமார் ${m} நிமிடம்`,
    storyWorst: (trip, m, hi) => `${trip}: சுமார் ${m} நிமிடம், மோசமானால் ${hi} வரை ஆகலாம்`,
    storyOpen: (trip, m) => `${trip}: ${m} நிமிடம் அல்லது கூடுதல்`,
    tag: 'நெரிசலா இல்லையா? முதலில் பாருங்கள்!', tagShort: 'முதலில் பாருங்கள்!', motoShort: 'மோட்டார்', flapHead: 'இப்போதைய கடப்பு',
    fastJb: 'JB-க்கு காரில் இப்போது மிக விரைவு', fastSg: 'சிங்கப்பூருக்கு காரில் மிக விரைவு', carJb: 'JB-க்கு காரில் இப்போது', carSg: 'சிங்கப்பூருக்கு காரில்', intoJb: 'JB-க்கு', intoSg: 'சிங்கப்பூருக்கு',
    jbShore: 'ஜொகூர் பாரு', sgShore: 'சிங்கப்பூர்',
    rangesLine: (moto, bus) => ['கார் நேரங்கள்.', moto ? `மோட்டார் சைக்கிள் ${moto} நிமி` : '', bus ? `பேருந்து ${bus} நிமி` : ''].filter(Boolean).join(' ').replace(/நிமி பேருந்து/, 'நிமி, பேருந்து') + (moto || bus ? '.' : ''),
    motoAny: 'மோட்டார் சைக்கிள், இரு திசையிலும்', busAny: 'பேருந்து, சாவடியிலிருந்து சாவடி',
    stampHead: 'கடப்பு பதிவு', stampNote: 'crosslah! முத்திரை, அதிகாரப்பூர்வ பதிவு அல்ல',
    greet: { christmas: 'கிறிஸ்துமஸ் வாழ்த்துகள்!', newyear: 'புத்தாண்டு வாழ்த்துகள்!', cny: 'சீனப் புத்தாண்டு வாழ்த்துகள்!', raya: 'ஹரி ராயா வாழ்த்துகள்!', deepavali: 'தீபாவளி வாழ்த்துகள்!', sg_national: 'சிங்கப்பூர் தேசிய தின வாழ்த்துகள்!', merdeka: 'மெர்டேக்கா தின வாழ்த்துகள்!' },
  },
};

/** crosslah-YYYY-MM-DD-HHMM.png in Singapore time */
export function storyFileName(now: number): string {
  const d = new Date(now + 8 * 3600_000).toISOString();
  return `crosslah-${d.slice(0, 10)}-${d.slice(11, 13)}${d.slice(14, 16)}.png`;
}

/** What the card says, or null before the board has numbers (the button stays off). */
export function storyModel(i: StoryInput, t: Dict): StoryModel | null {
  const w = STORY_WORDS[i.lang];
  if (!i.gauge) return null;
  const level = i.gauge.level;
  let slow: { trip: string; cell: NonNullable<StoryCell> } | null = null;
  const dirs = DIRS.map((d) => ({
    name: t[d],
    rows: CROSSINGS.map((c): StoryRow => {
      const cells = STORY_MODES.map((m) => {
        const x = i.cells[d][c][m];
        // a range only for car and motorbike; bus times come from timetables and queues, without one
        const cell: StoryCell = x && Number.isFinite(x.m) ? { m: Math.round(x.m), lo: m === 'bus' ? null : x.lo, hi: m === 'bus' ? null : x.hi, level: x.level, ...(x.open ? { open: true } : null) } : null;
        // one that may be longer still goes before any that is known: nobody can say it is not the slowest
        if (cell && (!slow || (!!cell.open === !!slow.cell.open ? cell.m > slow.cell.m : cell.open))) slow = { trip: w.storyTrip(t[c], d, m), cell };
        return cell;
      });
      const lvl = cells.reduce<Level>((a, x) => (x && x.level > a ? x.level : a), 0);
      return { name: t[c], level: lvl, word: t.level[lvl] ?? '', cells };
    }),
  }));
  if (!slow) return null;
  const { trip, cell } = slow as { trip: string; cell: NonNullable<StoryCell> };
  const line = cell.open ? w.storyOpen(trip, cell.m) : level >= 4 && cell.hi != null && cell.hi > cell.m ? w.storyWorst(trip, cell.m, cell.hi) : w.storySlowest(trip, cell.m);
  const at = new Date(i.now);
  const locale = LOCALE[i.lang] ?? 'en-SG';
  const cars: StoryCar[] = [];
  for (const c of CROSSINGS) for (const d of DIRS) {
    const x = i.cells[d][c].car, ok = x && Number.isFinite(x.m);
    const lvl: Level = ok ? x!.level : 0;
    cars.push({ c, d, name: t[c], m: ok ? Math.round(x!.m) : null, level: lvl, word: ok ? t.level[lvl] ?? '' : '', open: !!ok && !!x!.open });
  }
  const fastOf = (d: Direction) => {
    const best = cars.filter((x) => x.d === d && x.m != null).sort((a, b) => a.m! - b.m!)[0];
    return best ? { crossing: best.name, m: best.m!, level: best.level, word: best.word, open: best.open } : null;
  };
  const rangeOf = (m: 'moto' | 'bus'): StoryModel['ranges']['bus'] => {
    const all = DIRS.flatMap((d) => CROSSINGS.map((c) => i.cells[d][c][m])).filter((x) => x != null && Number.isFinite(x.m)), v = all.map((x) => Math.round(x!.m));
    return v.length ? [Math.min(...v), Math.max(...v), ...(all.some((x) => x!.open) ? [true as const] : [])] as [number, number, true?] : null;
  };
  return {
    level,
    dayShort: new Intl.DateTimeFormat(locale, { timeZone: SG, weekday: 'short', day: 'numeric', month: 'short' }).format(at).replace(',', ''),
    clock24: new Intl.DateTimeFormat('en-GB', { timeZone: SG, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at),
    cars, fast: { sg_to_jb: fastOf('sg_to_jb'), jb_to_sg: fastOf('jb_to_sg') }, ranges: { moto: rangeOf('moto'), bus: rangeOf('bus') }, words: w,
    deg: gaugeAngle(i.gauge.ratio),
    day: new Intl.DateTimeFormat(locale, { timeZone: SG, weekday: 'long', day: 'numeric', month: 'short' }).format(at),
    clock: new Intl.DateTimeFormat(locale, { timeZone: SG, hour: 'numeric', minute: '2-digit' }).format(at),
    head: w.storyNow[level],
    ask: w.storyAsk,
    line,
    dirs,
    file: storyFileName(i.now),
  };
}

// ---------- painting: lib/story/ (one draw function per look) ----------
/** The picture as a PNG in a look, once its fonts are in. */
export async function storyPng(s: StoryModel, look: LookId, t: Dict, fest: FestId | null): Promise<Blob> {
  return toPng((ctx) => drawLook(ctx, s, look, t, fest));
}

/** Share the card where the phone can share files; save it otherwise. Closing the share sheet does nothing.
 *  The image goes alone: on iPhone a link or text alongside it makes Instagram Stories drop out of the share sheet,
 *  or share only the link. The address is on the card, and the tip asks for a link sticker. */
export async function shareOrSave(
  file: File,
  env: { nav: Pick<Navigator, 'share' | 'canShare'> | null; save: (f: File) => void },
): Promise<'shared' | 'saved' | 'cancelled'> {
  const { nav, save } = env;
  const payload: ShareData = { files: [file] };
  if (nav && typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare(payload)) {
    try {
      await nav.share(payload);
      return 'shared';
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return 'cancelled';
    }
  }
  save(file);
  return 'saved';
}
