// Figures into sentences, in four languages. Every sentence comes from the same facts (figures.ts) as the bars beside it, so it cannot
// say anything else than they do. The hours have words of their own here: the browser's and the Worker's own time texts differ.
import type { Lang } from '../lib/i18n';
import { compare, type Facts, type Guides, type Run, type Way } from './figures';

export type Road = 'causeway' | 'second_link';

// ---- hours ----
const half = (h: number) => (h < 12 ? 'am' : 'pm');
const twelve = (h: number) => h % 12 || 12;
const MS = (h: number) => (h < 12 ? 'pagi' : h < 19 ? 'petang' : 'malam');
const ZH = (h: number) => (h < 5 ? '凌晨' : h < 9 ? '早上' : h < 12 ? '上午' : h === 12 ? '中午' : h < 17 ? '下午' : h < 19 ? '傍晚' : '晚上');
const TA = (h: number) => (h < 5 ? 'அதிகாலை' : h < 12 ? 'காலை' : h < 16 ? 'மதியம்' : h < 19 ? 'மாலை' : 'இரவு');
const NOON: Record<Lang, string> = { en: 'noon', ms: 'tengah hari', zh: '中午', ta: 'நண்பகல்' };
const MIDNIGHT: Record<Lang, string> = { en: 'midnight', ms: 'tengah malam', zh: '午夜', ta: 'நள்ளிரவு' };

const CLOCK: Record<Lang, (h: number) => string> = {
  en: (h) => `${twelve(h)} ${half(h)}`, ms: (h) => `${twelve(h)} ${MS(h)}`, zh: (h) => `${ZH(h)} ${twelve(h)} 点`, ta: (h) => `${TA(h)} ${twelve(h)}`,
};
/** "9 am", "noon" */
export const hourText = (h: number, lang: Lang): string => (h === 0 ? MIDNIGHT[lang] : h === 12 ? NOON[lang] : CLOCK[lang](h));

/** The short hour of a table row or a chart's edge. */
export function hourCell(h: number, lang: Lang): string {
  if (lang === 'ms') return `${twelve(h)} ${h === 0 ? 'mlm' : h === 12 ? 'tgh' : MS(h)}`;
  if (lang === 'zh') return `${h} 点`;
  if (lang === 'ta') return `${h === 0 ? 'இரவு' : h === 12 ? 'பகல்' : TA(h)} ${twelve(h)}`;
  return CLOCK.en(h);
}

const named = (h: number) => h === 0 || h === 12;
/** "5 to 9 am", "9 am to 1 pm", "8 am to noon" */
export function span(r: Run, lang: Lang): string {
  const a = hourText(r.from, lang), b = hourText(r.to, lang), last = (r.to + 23) % 24, plain = !named(r.from) && !named(r.to) && r.from < r.to;
  if (lang === 'en') return plain && half(r.from) === half(r.to) ? `${twelve(r.from)} to ${b}` : `${a} to ${b}`;
  if (lang === 'ms') return plain && MS(r.from) === MS(r.to) ? `${twelve(r.from)} hingga ${b}` : `${a} hingga ${b}`;
  // the part of the day is said once while the hours before the end are all in it
  if (lang === 'zh') return `${a}到${plain && ZH(r.from) === ZH(last) ? ` ${twelve(r.to)} 点` : b}`;
  return `${a} முதல் ${plain && TA(r.from) === TA(last) ? twelve(r.to) : b} வரை`;
}
const allDay = (r: Run) => r.from === r.to;
const list = (r: Run[], lang: Lang) => r.map((x) => span(x, lang)).join({ en: ' and ', ms: ' dan ', zh: '、', ta: ', ' }[lang]);
const before = (h: number, lang: Lang) => ({
  en: `before ${hourText(h, lang)}`, ms: `sebelum ${hourText(h, lang)}`, zh: `${hourText(h, lang)}前`,
  ta: h === 12 ? 'நண்பகலுக்கு முன்' : `${hourText(h, lang)}-க்கு முன்`,
}[lang]);
const around = (h: number, lang: Lang) => ({ en: `around ${hourText(h, lang)}`, ms: `sekitar ${hourText(h, lang)}`, zh: `${hourText(h, lang)}左右`, ta: `${hourText(h, lang)} அளவில்` }[lang]);

// ---- under a chart ----
/** nothing stands out: no slow hours, and the quick ones are all of them */
const even = (f: Facts) => allDay(f.quick) && !f.slow.length;
/** the quick hours are nearly the whole day, so they are not worth naming */
const most = (f: Facts) => (f.quick.to - f.quick.from + 24) % 24 > 16;
const peakText = (h: number, lang: Lang) => ({ en: `, with the peak at ${hourText(h, lang)}`, ms: `, kemuncak ${hourText(h, lang)}`, zh: `，${hourText(h, lang)}最塞`, ta: `, உச்சம் ${hourText(h, lang)}` }[lang]);

export function slowLine(f: Facts, lang: Lang): string {
  if (even(f)) return '';
  if (f.slow.some(allDay)) {
    const peak = allDay(f.quick) ? '' : peakText(f.peak, lang);
    return { en: `Slow all day${peak}.`, ms: `Perlahan sepanjang hari${peak}.`, zh: `整天都慢${peak}。`, ta: `நாள் முழுவதும் மெதுவானது${peak}.` }[lang];
  }
  const when = f.around !== null ? around(f.around, lang) : list(f.slow, lang) + (f.namePeak ? peakText(f.peak, lang) : '');
  return { en: `Slowest ${when}.`, ms: `Paling perlahan ${when}.`, zh: `最慢：${when}。`, ta: `மெதுவானது: ${when}.` }[lang];
}

/** the quick hours: "before 7 am", "from 9 pm to 4 am", "1 to 5 am" */
function quickWhen(r: Run, lang: Lang): string {
  if (r.from === 0) return before(r.to, lang);
  if ((r.to - r.from + 24) % 24 === 1) return around(r.from, lang);
  return (lang === 'en' && (half(r.from) !== half(r.to) || r.from > r.to) ? 'from ' : '') + span(r, lang);
}
/** the same in the middle of a sentence: "from 5 to 8 am", "before 7 am" */
const since = (r: Run, lang: Lang) => quickWhen(r, lang).replace(/^(?!before|from|around|sebelum|sekitar)/, { en: 'from ', ms: 'dari ', zh: '', ta: '' }[lang]);
export function quickLine(f: Facts, lang: Lang): string {
  if (allDay(f.quick)) return { en: 'About the same at any hour.', ms: 'Hampir sama pada setiap jam.', zh: '每个钟点都差不多。', ta: 'எந்த நேரத்திலும் ஏறக்குறைய ஒன்றே.' }[lang];
  if (most(f)) return '';
  const when = quickWhen(f.quick, lang);
  return { en: `Quickest ${when}.`, ms: `Paling cepat ${when}.`, zh: `最快：${when}。`, ta: `வேகமானது: ${when}.` }[lang];
}

// ---- the answer ----
const five = (n: number) => Math.round(n / 5) * 5;
const about = (a: number, b: number, lang: Lang) => {
  const [lo, hi] = [five(a), five(b)], n = lo === hi ? `${lo}` : { en: `${lo} to ${hi}`, ms: `${lo} hingga ${hi}`, zh: `${lo} 至 ${hi}`, ta: `${lo} முதல் ${hi}` }[lang];
  return { en: `about ${n} minutes`, ms: `kira-kira ${n} minit`, zh: `约 ${n} 分钟`, ta: `சுமார் ${n} நிமிடங்கள்` }[lang];
};
const BY: Record<Way, Record<Lang, string>> = {
  car: { en: 'By car', ms: 'Dengan kereta', zh: '开车', ta: 'காரில்' }, moto: { en: 'By motorbike', ms: 'Dengan motosikal', zh: '骑摩托车', ta: 'மோட்டார் சைக்கிளில்' },
  bus: { en: 'By bus', ms: 'Dengan bas', zh: '搭巴士', ta: 'பேருந்தில்' }, walk: { en: 'On foot', ms: 'Berjalan kaki', zh: '步行', ta: 'நடந்து' },
};
const OVER: Record<Road, Record<Lang, string>> = {
  causeway: { en: 'over the Causeway', ms: 'melalui Tambak', zh: '走长堤', ta: 'காஸ்வே வழியாக' },
  second_link: { en: 'over the Second Link', ms: 'melalui Laluan Kedua', zh: '走第二通道', ta: 'இரண்டாவது இணைப்பு வழியாக' },
};
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** To JB on working days: the usual minutes, and the slow hours. `way`: said only where the page is not about one way. */
export function leadLines(f: Facts, road: Road, way: Way | null, lang: Lang): string[] {
  const over = capital(way ? `${BY[way][lang]} ${OVER[road][lang]}`.replace(/(?<=[一-鿿]) (?=[一-鿿])/, '') : OVER[road][lang]);
  const quick = about(f.quickMin, f.quickMax, lang), peak = about(f.peakMin, f.peakMin, lang), when = most(f) || allDay(f.quick) ? '' : since(f.quick, lang);
  // the hours come first: "about 40 minutes before 8 am" could be read as 7:20
  const usual = allDay(f.quick)
    ? { en: `${over} it usually takes ${quick} at any hour.`, ms: `${over}, biasanya ${quick} pada setiap jam.`, zh: `${over}，每个钟点通常都${quick}。`, ta: `${over}, எந்த நேரத்திலும் வழக்கமாக ${quick}.` }[lang]
    : {
      en: `${over}${when && ` ${when},`} it usually takes ${quick}, and ${peak} at the busiest hour.`, ms: `${over}${when && ` ${when}`}, biasanya ${quick}, dan ${peak} pada waktu paling sesak.`,
      zh: `${over}，${when}通常${quick}，最塞的时候${peak}。`, ta: `${over}, ${when && `${when} `}வழக்கமாக ${quick}; மிகவும் நெரிசலான நேரத்தில் ${peak}.`,
    }[lang];
  if (even(f)) return [usual];
  const slow = f.slow.some(allDay)
    ? { en: 'On working days it is slow to JB all day.', ms: 'Pada hari bekerja, perjalanan ke JB perlahan sepanjang hari.', zh: '工作日去新山整天都慢。', ta: 'வேலை நாட்களில் JB-க்குச் செல்வது நாள் முழுவதும் மெதுவானது.' }[lang]
    : f.around !== null
      ? { en: `On working days it is slowest to JB ${around(f.around, lang)}.`, ms: `Pada hari bekerja, paling perlahan ke JB ${around(f.around, lang)}.`, zh: `工作日去新山${around(f.around, lang)}最慢。`, ta: `வேலை நாட்களில் JB-க்குச் செல்ல ${around(f.around, lang)} மிக மெதுவானது.` }[lang]
      : { en: `On working days the slow hours to JB are ${list(f.slow, lang)}.`, ms: `Pada hari bekerja, waktu perlahan ke JB ialah ${list(f.slow, lang)}.`, zh: `工作日去新山较慢的时段是${list(f.slow, lang)}。`, ta: `வேலை நாட்களில் JB-க்குச் செல்ல மெதுவான நேரங்கள்: ${list(f.slow, lang)}.` }[lang];
  return [usual, slow];
}

// ---- the two roads ----
const NAME: Record<Road, Record<Lang, string>> = {
  causeway: { en: 'the Causeway', ms: 'Tambak', zh: '长堤', ta: 'காஸ்வே' }, second_link: { en: 'the Second Link', ms: 'Laluan Kedua', zh: '第二通道', ta: 'இரண்டாவது இணைப்பு' },
};
/** Which road is quicker at the latest estimate, each way. Null when no direction has both. */
export function roadsLine(now: Guides['now'], way: Way, lang: Lang): string | null {
  const say = (dir: 'sg_to_jb' | 'jb_to_sg') => {
    const s = now[`second_link_${dir}`]?.[way], c = now[`causeway_${dir}`]?.[way];
    if (s === undefined || c === undefined) return [];
    const { quicker, by } = compare(s, c), q = quicker && NAME[quicker][lang], jb = dir === 'sg_to_jb';
    return [{
      en: `${jb ? 'To JB' : 'To Singapore'}, ${q ? `${q} is ${by} minutes quicker` : 'both are about the same'}${jb ? ' right now' : ''}.`,
      ms: `${jb ? 'Ke JB' : 'Ke Singapura'}, ${q ? `${q} lebih cepat ${by} minit` : 'kedua-duanya hampir sama'}${jb ? ' sekarang' : ''}.`,
      zh: `${jb ? '现在去新山' : '回新加坡'}，${q ? `走${q}快 ${by} 分钟` : '两边差不多'}。`,
      ta: `${jb ? 'இப்போது JB-க்கு' : 'சிங்கப்பூருக்கு'} ${q ? `${q} ${by} நிமிடங்கள் வேகமானது` : 'இரண்டும் ஏறக்குறைய ஒன்றே'}.`,
    }[lang]];
  };
  const out = [...say('sg_to_jb'), ...say('jb_to_sg')];
  return out.length ? out.join(lang === 'zh' ? '' : ' ') : null;
}

export const TOWN: Record<Road, Record<Lang, string>> = {
  causeway: { en: 'Woodlands', ms: 'Woodlands', zh: '兀兰', ta: 'உட்லண்ட்ஸ்' }, second_link: { en: 'Tuas', ms: 'Tuas', zh: '大士', ta: 'துவாஸ்' },
};
export function pairLine(second: number, causeway: number, lang: Lang): string {
  const { quicker, by } = compare(second, causeway);
  if (!quicker) return { en: 'About the same', ms: 'Hampir sama', zh: '差不多', ta: 'ஏறக்குறைய ஒன்றே' }[lang];
  const t = TOWN[quicker][lang];
  return { en: `${t} ${by} min quicker`, ms: `${t} lebih cepat ${by} min`, zh: `${t}快 ${by} 分钟`, ta: `${t} ${by} நிமி வேகமானது` }[lang];
}

// ---- time and date ----
const MONTHS: Record<'en' | 'ms' | 'ta', string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ms: ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'],
  ta: ['ஜனவரி', 'பிப்ரவரி', 'மார்ச்', 'ஏப்ரல்', 'மே', 'ஜூன்', 'ஜூலை', 'ஆகஸ்ட்', 'செப்டம்பர்', 'அக்டோபர்', 'நவம்பர்', 'டிசம்பர்'],
};
/** '2027-01-01' as a date in words */
export function dayText(iso: string, lang: Lang): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (lang === 'zh') return `${y} 年 ${m} 月 ${d} 日`;
  return lang === 'ta' ? `${y} ${MONTHS.ta[m - 1]} ${d}` : `${d} ${MONTHS[lang][m - 1]} ${y}`;
}
/** epoch seconds as the time in Singapore */
export function clockText(at: number, lang: Lang): string {
  const t = new Date((at + 8 * 3600) * 1000), h = t.getUTCHours(), hm = `${twelve(h)}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
  return { en: `${hm} ${half(h)}`, ms: `${hm} ${MS(h)}`, zh: `${ZH(h)} ${hm}`, ta: `${TA(h)} ${hm}` }[lang];
}
