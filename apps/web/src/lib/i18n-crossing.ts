// Words for "Your crossing" (the Home card, the Now list and the story card) and the Settings switch, kept out of the
// main dictionary: only the screens that load on demand use them.
import type { Lang } from './i18n';

const en = {
  shareNew: 'New: while you share, your phone also keeps your own crossings for 48 hours to show you. Nothing new is sent.',
  autoDirSetting: 'Pick my direction from where I am',
  autoDirSettingNote: 'Uses your location only if you already allowed it. Worked out on your phone, never sent.',
  yourCrossing: 'Your crossing', yourCrossings: 'Your recent crossings', stageBetween: 'Bus, car and walking in between',
  ckBsi: 'JB checkpoint (BSI)', ckKsab: 'JB checkpoint (KSAB)', ckWoodlands: 'Woodlands Checkpoint', ckTuas: 'Tuas Checkpoint',
  countedYes: 'Your times were part of the live board.',
  countedNo: 'Live times show once 5 people share at a checkpoint. Invite a friend to share.',
  ms1: 'Your first shared crossing. Thank you!', msN: (n: number) => `${n} crossings shared.`,
  sharedCount: (n: number) => `You've shared ${n} crossing${n === 1 ? '' : 's'}`,
  tripTitle: (d: string, m: number) => `I crossed ${d} in ${m} min`,
};
export type CrossingWords = typeof en;
const ms: CrossingWords = {
  shareNew: 'Baharu: semasa anda berkongsi, telefon anda juga menyimpan lintasan anda sendiri selama 48 jam untuk dipaparkan kepada anda. Tiada apa-apa baharu dihantar.',
  autoDirSetting: 'Pilih arah berdasarkan lokasi saya',
  autoDirSettingNote: 'Guna lokasi anda hanya jika anda sudah membenarkannya. Dikira dalam telefon anda, tidak dihantar.',
  yourCrossing: 'Lintasan anda', yourCrossings: 'Lintasan anda baru-baru ini', stageBetween: 'Bas, kereta dan berjalan kaki di antaranya',
  ckBsi: 'CIQ JB (BSI)', ckKsab: 'CIQ JB (KSAB)', ckWoodlands: 'Pusat Pemeriksaan Woodlands', ckTuas: 'Pusat Pemeriksaan Tuas',
  countedYes: 'Masa anda menjadi sebahagian daripada papan langsung.',
  countedNo: 'Masa langsung dipaparkan apabila 5 orang berkongsi di satu pusat pemeriksaan. Ajak rakan berkongsi.',
  ms1: 'Lintasan pertama yang anda kongsi. Terima kasih!', msN: (n: number) => `${n} lintasan dikongsi.`,
  sharedCount: (n: number) => `Anda telah berkongsi ${n} lintasan`,
  tripTitle: (d: string, m: number) => `Saya melintas ${d} dalam ${m} min`,
};
const zh: CrossingWords = {
  shareNew: '新功能：分享时，你的手机也会保存你自己的过关记录 48 小时，方便你查看。不会发送任何新数据。',
  autoDirSetting: '按我所在的位置选择方向',
  autoDirSettingNote: '只在你已允许定位时使用。在手机上计算，不会发送。',
  yourCrossing: '你的过关', yourCrossings: '你最近的过关', stageBetween: '中间的巴士、车程和步行',
  ckBsi: '新山关卡（BSI）', ckKsab: '新山关卡（KSAB）', ckWoodlands: '兀兰关卡', ckTuas: '大士关卡',
  countedYes: '你的时间已计入实时看板。',
  countedNo: '一个关卡有 5 人分享时才会显示实时时间。邀请朋友一起分享。',
  ms1: '你第一次分享过关。谢谢！', msN: (n: number) => `已分享 ${n} 次过关。`,
  sharedCount: (n: number) => `你已分享 ${n} 次过关`,
  tripTitle: (d: string, m: number) => `我 ${m} 分钟过关（${d}）`,
};
const ta: CrossingWords = {
  shareNew: 'புதியது: நீங்கள் பகிரும்போது, உங்கள் சொந்தக் கடப்புகளை உங்களுக்குக் காட்ட உங்கள் தொலைபேசி 48 மணி நேரம் வைத்திருக்கும். புதிதாக எதுவும் அனுப்பப்படாது.',
  autoDirSetting: 'நான் இருக்கும் இடத்தைக் கொண்டு திசையைத் தேர்ந்தெடு',
  autoDirSettingNote: 'நீங்கள் ஏற்கனவே அனுமதித்திருந்தால் மட்டுமே இருப்பிடம் பயன்படும். உங்கள் தொலைபேசியிலேயே கணக்கிடப்படும், அனுப்பப்படாது.',
  yourCrossing: 'உங்கள் கடப்பு', yourCrossings: 'உங்கள் சமீபத்திய கடப்புகள்', stageBetween: 'இடையில் பேருந்து, கார், நடை',
  ckBsi: 'JB சோதனைச் சாவடி (BSI)', ckKsab: 'JB சோதனைச் சாவடி (KSAB)', ckWoodlands: 'உட்லண்ட்ஸ் சோதனைச் சாவடி', ckTuas: 'துவாஸ் சோதனைச் சாவடி',
  countedYes: 'உங்கள் நேரங்கள் நேரலைப் பலகையில் சேர்ந்தன.',
  countedNo: 'ஒரு சோதனைச் சாவடியில் 5 பேர் பகிர்ந்தால் நேரலை நேரங்கள் தெரியும். ஒரு நண்பரையும் பகிர அழையுங்கள்.',
  ms1: 'நீங்கள் பகிர்ந்த முதல் கடப்பு. நன்றி!', msN: (n: number) => `${n} கடப்புகள் பகிரப்பட்டன.`,
  sharedCount: (n: number) => `நீங்கள் ${n} கடப்புகளைப் பகிர்ந்துள்ளீர்கள்`,
  tripTitle: (d: string, m: number) => `${d}: ${m} நிமிடத்தில் கடந்தேன்`,
};
export const CROSSING_WORDS: Record<Lang, CrossingWords> = { en, ms, zh, ta };
