// The words of the Answer look (v2.0.0): it answers in sentences. Loaded with that look only.
// Malay, Chinese and Tamil still need a native speaker's eye (follow-up list).
import type { Lang } from './i18n';
import type { Level } from './levels';
import type { Crossing, Mode } from './types';

export type PageKey = 'cams' | 'set' | 'alerts' | 'how';
export type AnswerWords = {
  ask: (time: string) => string;
  /** no time, then one for each level */
  lead: [string, string, string, string, string, string];
  take: Record<Crossing, string>; same: string;
  minBy: Record<Mode, string>; slower: (n: number) => string; quicker: (n: number) => string; others: string;
  titles: Record<PageKey, string>;
};
export const ANSWER_WORDS: Record<Lang, AnswerWords> = {
  en: {
    ask: (x) => `Jam or not? At ${x}:`,
    lead: ['No time yet.', 'No jam.', 'Normal traffic.', 'Jam a bit.', 'Jammed.', 'Very jammed.'],
    take: { causeway: 'Take the Causeway.', second_link: 'Take the Second Link.' }, same: 'Both are about the same.',
    minBy: { car: 'min by car', moto: 'min by motorbike', bus: 'min by bus', walk: 'min on foot' }, slower: (n) => `${n} min slower.`, quicker: (n) => `${n} min quicker.`, others: 'Going another way?',
    titles: { cams: 'See for yourself.', set: 'Make it yours.', alerts: 'Any trouble?', how: 'How do we know?' },
  },
  ms: {
    ask: (x) => `Sesak atau tidak? Pada ${x}:`,
    lead: ['Belum ada masa.', 'Tidak sesak.', 'Trafik biasa.', 'Sesak sedikit.', 'Sesak.', 'Sangat sesak.'],
    take: { causeway: 'Ikut Tambak.', second_link: 'Ikut Laluan Kedua.' }, same: 'Kedua-duanya lebih kurang sama.',
    minBy: { car: 'min dengan kereta', moto: 'min dengan motosikal', bus: 'min dengan bas', walk: 'min berjalan kaki' }, slower: (n) => `${n} min lebih lambat.`, quicker: (n) => `${n} min lebih cepat.`, others: 'Cara lain?',
    titles: { cams: 'Lihat sendiri.', set: 'Ikut cara anda.', alerts: 'Ada masalah?', how: 'Bagaimana kami tahu?' },
  },
  zh: {
    ask: (x) => `堵不堵？${x}：`,
    lead: ['暂时没有时间。', '不堵。', '车流正常。', '有点堵。', '堵车。', '非常堵。'],
    take: { causeway: '走长堤。', second_link: '走第二通道。' }, same: '两边差不多。',
    minBy: { car: '分钟，开车', moto: '分钟，骑摩托', bus: '分钟，坐巴士', walk: '分钟，步行' }, slower: (n) => `慢 ${n} 分钟。`, quicker: (n) => `快 ${n} 分钟。`, others: '换种方式？',
    titles: { cams: '自己看看。', set: '按你的喜好。', alerts: '有状况吗？', how: '我们怎么知道？' },
  },
  ta: {
    ask: (x) => `நெரிசலா, இல்லையா? ${x}:`,
    lead: ['இன்னும் நேரம் இல்லை.', 'நெரிசல் இல்லை.', 'வழக்கமான போக்குவரத்து.', 'கொஞ்சம் நெரிசல்.', 'நெரிசல்.', 'கடும் நெரிசல்.'],
    take: { causeway: 'காஸ்வேயில் செல்லுங்கள்.', second_link: 'இரண்டாவது இணைப்பில் செல்லுங்கள்.' }, same: 'இரண்டும் ஏறக்குறைய ஒன்றே.',
    minBy: { car: 'நிமி, காரில்', moto: 'நிமி, மோட்டார் சைக்கிளில்', bus: 'நிமி, பேருந்தில்', walk: 'நிமி, நடந்து' }, slower: (n) => `${n} நிமி கூடுதல்.`, quicker: (n) => `${n} நிமி குறைவு.`, others: 'வேறு வழியா?',
    titles: { cams: 'நீங்களே பாருங்கள்.', set: 'உங்கள் விருப்பப்படி.', alerts: 'ஏதும் சிக்கலா?', how: 'எப்படி அறிகிறோம்?' },
  },
};

export const SAME_MIN = 3;
/** "Jam a bit. Take the Causeway." `a` is the time on screen; `saves` the quicker crossing when the published data says so;
 *  `open`: this time or the other may be more, so they are not "about the same". */
export function sentence(lang: Lang, names: Record<Crossing, string>, a: { c: Crossing; m: number | null; level: Level; open?: boolean }, other: number | null, saves: Crossing | null): string {
  const w = ANSWER_WORDS[lang], stop = lang === 'zh' ? '。' : '.';
  if (a.m == null) return w.lead[0];
  const lead = a.level ? w.lead[a.level] : '', way = saves ? w.take[saves] : other != null && !a.open && Math.abs(a.m - other) <= SAME_MIN ? w.same : '';
  return [lead, way].filter(Boolean).join(lang === 'zh' ? '' : ' ') || `${names[a.c]}${stop}`;
}
