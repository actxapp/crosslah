// The words of the Dial look (v2.0.0). Loaded with that look only.
// Malay, Chinese and Tamil still need a native speaker's eye (follow-up list).
import type { Lang } from './i18n';

/** how to read the week's small clocks */
export const CLOCKS: Record<Lang, string> = {
  en: 'Each ring is one day: midnight at the top, noon at the bottom. Tap an hour on it.',
  ms: 'Setiap gelang ialah satu hari: tengah malam di atas, tengah hari di bawah. Ketik satu jam padanya.',
  zh: '每个圆环是一天：顶部是午夜，底部是正午。点一下圆环上的钟点。',
  ta: 'ஒவ்வொரு வளையமும் ஒரு நாள்: மேலே நள்ளிரவு, கீழே நண்பகல். அதில் ஒரு மணியைத் தட்டவும்.',
};
/** the round picture on Cameras (v2.0.1) */
export const TURN: Record<Lang, string> = {
  en: 'Turn the ring to look back over the last hour.',
  ms: 'Pusing gelang untuk melihat sejam yang lepas.',
  zh: '转动圆环，回看过去一小时。',
  ta: 'கடந்த ஒரு மணிநேரத்தைப் பார்க்க வளையத்தைச் சுழற்றவும்.',
};
