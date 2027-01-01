// Words of the extra Shophouse tiles (v2.0.1), in the look's own file: nobody else downloads them.
// Malay, Chinese and Tamil still need a native speaker's eye (follow-up list).
import type { Lang } from './i18n';
import type { RainState } from './tiles';

type Words = {
  laterH: string; laterAt: (min: number, c: string) => string; laterNow: string; laterNo: string; laterNone: string;
  rain: Record<RainState, string>;
  weekH: (hour: string) => string; weekSub: (c: string, mode: string) => string; busiest: string; everyHour: string;
  busesH: string; busesOn: string; busesMap: string;
  move: string; done: string; up: (x: string) => string; down: (x: string) => string; at: (x: string, i: number, n: number) => string;
};
export const TILE_WORDS: Record<Lang, Words> = {
  en: {
    laterH: 'Go later?', laterAt: (n, c) => `About ${n} min by the ${c}, the quickest hour left today`, laterNow: 'Go now', laterNo: 'Waiting won\'t save much time today', laterNone: 'Today is nearly over. See tomorrow in Plan',
    rain: { now: 'Raining now', soon: 'Rain soon', later: 'Rain later', none: 'No rain forecast today', unknown: 'Weather' },
    weekH: (h) => `The week ahead at ${h}`, weekSub: (c, m) => `Usual times: ${c}, ${m}`, busiest: 'the busiest hour', everyHour: 'Every hour',
    busesH: 'Live buses', busesOn: 'on the Causeway now. See all routes', busesMap: 'Live buses and all routes on the map',
    move: 'Move my tiles', done: 'Done', up: (x) => `Move earlier: ${x}`, down: (x) => `Move later: ${x}`, at: (x, i, n) => `${x}: place ${i} of ${n}`,
  },
  ms: {
    laterH: 'Pergi lewat?', laterAt: (n, c) => `Kira-kira ${n} min ikut ${c}, jam terpantas yang tinggal hari ini`, laterNow: 'Pergi sekarang', laterNo: 'Menunggu tidak banyak menjimatkan masa hari ini', laterNone: 'Hari ini hampir tamat. Lihat esok dalam Rancang',
    rain: { now: 'Hujan sekarang', soon: 'Hujan nanti', later: 'Hujan kemudian', none: 'Tiada ramalan hujan hari ini', unknown: 'Cuaca' },
    weekH: (h) => `Minggu akan datang, ${h}`, weekSub: (c, m) => `Masa biasa: ${c}, ${m}`, busiest: 'jam paling sibuk', everyHour: 'Setiap jam',
    busesH: 'Bas langsung', busesOn: 'di Tambak sekarang. Lihat semua laluan', busesMap: 'Bas langsung dan semua laluan di peta',
    move: 'Susun jubin saya', done: 'Selesai', up: (x) => `Alih ke depan: ${x}`, down: (x) => `Alih ke belakang: ${x}`, at: (x, i, n) => `${x}: tempat ${i} daripada ${n}`,
  },
  zh: {
    laterH: '晚点走？', laterAt: (n, c) => `走${c}约 ${n} 分钟，是今天余下最快的时段`, laterNow: '现在走', laterNo: '今天再等也省不了多少时间', laterNone: '今天快结束了。请在“规划”看明天',
    rain: { now: '正在下雨', soon: '快下雨了', later: '稍后有雨', none: '今天预计无雨', unknown: '天气' },
    weekH: (h) => `未来一周${h}`, weekSub: (c, m) => `平常时间：${c}，${m}`, busiest: '最繁忙的时段', everyHour: '每小时',
    busesH: '实时巴士', busesOn: '辆在长堤上。查看所有路线', busesMap: '地图上的实时巴士和所有路线',
    move: '移动我的瓷砖', done: '完成', up: (x) => `前移：${x}`, down: (x) => `后移：${x}`, at: (x, i, n) => `${x}：第 ${i} / ${n} 位`,
  },
  ta: {
    laterH: 'பிறகு செல்லலாமா?', laterAt: (n, c) => `${c} வழியாகச் சுமார் ${n} நிமி, இன்று மீதமுள்ளதில் விரைவான நேரம்`, laterNow: 'இப்போதே', laterNo: 'இன்று காத்திருந்தாலும் அதிக நேரம் மிச்சமாகாது', laterNone: 'இன்று முடியப் போகிறது. நாளையதைத் திட்டத்தில் பார்க்கவும்',
    rain: { now: 'இப்போது மழை', soon: 'விரைவில் மழை', later: 'பிறகு மழை', none: 'இன்று மழை எதிர்பார்ப்பு இல்லை', unknown: 'வானிலை' },
    weekH: (h) => `வரும் வாரம் ${h}`, weekSub: (c, m) => `வழக்கமான நேரம்: ${c}, ${m}`, busiest: 'மிகப் பரபரப்பான நேரம்', everyHour: 'ஒவ்வொரு மணியும்',
    busesH: 'நேரலைப் பேருந்து', busesOn: 'காஸ்வேயில் இப்போது. எல்லா வழித்தடங்களும்', busesMap: 'நேரலைப் பேருந்துகள், எல்லா வழித்தடங்களும் வரைபடத்தில்',
    move: 'என் ஓடுகளை நகர்த்து', done: 'முடிந்தது', up: (x) => `முன்னே நகர்த்து: ${x}`, down: (x) => `பின்னே நகர்த்து: ${x}`, at: (x, i, n) => `${x}: ${n}-இல் ${i}-ஆம் இடம்`,
  },
};
