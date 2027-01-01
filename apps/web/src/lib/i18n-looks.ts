// Words of the looks (v2.0.0): the header's two quick buttons, the "new look" line and Settings > Appearance.
// Malay, Chinese and Tamil still need a native speaker's eye (follow-up list).
import type { Lang } from './i18n';
import type { LookId, TabPref } from './looks';

export type LookWords = {
  /** the direction button: short on screen, in full for screen readers */
  toJb: string; toSg: string;
  langNow: (name: string) => string; modeNow: (name: string) => string;
  modeH: string; lookH: string; tabsH: string; more: string;
  looks: Record<LookId, string>; tabs: Record<TabPref, string>;
  loading: string; fail: string;
  noteSay: string; noteBack: string; noteAll: string;
  /** top of Now: which way to go, and the words of the table */
  saves: (c: string, min: number) => string; same: string; by: string; noWalk: string; strait: string;
};

export const LOOK_WORDS: Record<Lang, LookWords> = {
  en: {
    toJb: 'To JB', toSg: 'To SG', langNow: (n) => `Language: ${n}`, modeNow: (n) => `Light or dark: ${n}`,
    modeH: 'Light or dark', lookH: 'Look', tabsH: 'Bottom tabs', more: 'More looks and tab styles',
    looks: { strait: 'Strait', gantry: 'Gantry', answer: 'Answer', passport: 'Passport', shophouse: 'Shophouse', dial: 'Dial', classic: 'Classic' },
    tabs: { look: 'Same as the look', bar: 'Bar', float: 'Floating', words: 'Words', round: 'Round' },
    loading: 'Loading', fail: 'That look could not load. Check your connection and try again.',
    noteSay: 'crosslah! has a new look.', noteBack: 'Back to Classic', noteAll: 'All looks',
    saves: (c, n) => `${c} saves you ${n} min`, same: 'Both take about the same now', by: 'By', noWalk: 'No walkway', strait: 'Johor Strait',
  },
  ms: {
    toJb: 'Ke JB', toSg: 'Ke SG', langNow: (n) => `Bahasa: ${n}`, modeNow: (n) => `Cerah atau gelap: ${n}`,
    modeH: 'Cerah atau gelap', lookH: 'Rupa', tabsH: 'Tab bawah', more: 'Lagi rupa dan gaya tab',
    looks: { strait: 'Selat', gantry: 'Gantri', answer: 'Jawapan', passport: 'Pasport', shophouse: 'Rumah kedai', dial: 'Dail', classic: 'Klasik' },
    tabs: { look: 'Ikut rupa', bar: 'Bar', float: 'Terapung', words: 'Perkataan', round: 'Bulat' },
    loading: 'Memuatkan', fail: 'Rupa itu tidak dapat dimuatkan. Semak sambungan anda dan cuba lagi.',
    noteSay: 'crosslah! ada rupa baharu.', noteBack: 'Kembali ke Klasik', noteAll: 'Semua rupa',
    saves: (c, n) => `${c} jimat ${n} min`, same: 'Kedua-duanya lebih kurang sama sekarang', by: 'Dengan', noWalk: 'Tiada laluan', strait: 'Selat Johor',
  },
  zh: {
    toJb: '去新山', toSg: '去新加坡', langNow: (n) => `语言：${n}`, modeNow: (n) => `浅色或深色：${n}`,
    modeH: '浅色或深色', lookH: '外观', tabsH: '底部标签', more: '更多外观和标签样式',
    looks: { strait: '海峡', gantry: '路牌', answer: '直说', passport: '护照', shophouse: '店屋', dial: '表盘', classic: '经典' },
    tabs: { look: '跟随外观', bar: '满版', float: '悬浮', words: '文字', round: '圆钮' },
    loading: '加载中', fail: '这个外观无法加载。请检查网络后再试。',
    noteSay: 'crosslah! 换了新外观。', noteBack: '换回经典', noteAll: '所有外观',
    saves: (c, n) => `走${c}快 ${n} 分钟`, same: '现在两边差不多', by: '方式', noWalk: '不能步行', strait: '柔佛海峡',
  },
  ta: {
    toJb: 'JB-க்கு', toSg: 'SG-க்கு', langNow: (n) => `மொழி: ${n}`, modeNow: (n) => `வெளிர் அல்லது இருள்: ${n}`,
    modeH: 'வெளிர் அல்லது இருள்', lookH: 'தோற்றம்', tabsH: 'கீழ்த் தாவல்கள்', more: 'மேலும் தோற்றங்கள், தாவல் பாணிகள்',
    looks: { strait: 'நீரிணை', gantry: 'பலகை', answer: 'பதில்', passport: 'கடவுச்சீட்டு', shophouse: 'கடைவீடு', dial: 'அளவி', classic: 'பழையது' },
    tabs: { look: 'தோற்றத்தைப் போலவே', bar: 'பட்டை', float: 'மிதக்கும்', words: 'சொற்கள்', round: 'வட்டம்' },
    loading: 'ஏற்றுகிறது', fail: 'அந்தத் தோற்றத்தை ஏற்ற முடியவில்லை. இணைப்பைச் சரிபார்த்து மீண்டும் முயலவும்.',
    noteSay: 'crosslah!-க்குப் புதிய தோற்றம்.', noteBack: 'பழையதற்குத் திரும்பு', noteAll: 'எல்லாத் தோற்றங்களும்',
    saves: (c, n) => `${c}: ${n} நிமி மிச்சம்`, same: 'இரண்டும் இப்போது ஏறக்குறைய ஒன்றே', by: 'வழி', noWalk: 'நடை\u00adபாதை இல்லை', strait: 'ஜோகூர் நீரிணை',
  },
};
/** the language button's short code: a person looks for their own */
export const LANG_CODE: Record<Lang, string> = { en: 'EN', ms: 'BM', zh: '中', ta: 'த' };
