// v1.6.8: the share sheet's words, kept out of the main dictionary: only the screens that load on demand use them.
import type { Lang } from './i18n';
import type { LookId } from './story/looks';

const en = {
  sendLink: 'Send link', sharePicture: 'Share picture', sheetTitle: 'Share a picture', sheetTimes: "Today's times", sheetTrip: 'My crossing',
  lookLabel: 'Look', making: 'Making…', noPicture: 'No picture right now: the times are not up to date. Try again in a minute.', saveToPhone: 'Save to phone',
  tripNotice: 'The picture shows where crosslah! last saw you and when. Nothing leaves your phone unless you share it.',
  lookNames: <Record<LookId, string>>{ classic: 'Classic', night: 'Night board', strait: 'Strait map', big: 'Big number', flap: 'Departures', kopi: 'Kopi board', stamp: 'Passport', festive: 'Festive' },
  lookShort: <Record<LookId, string>>{ classic: 'Classic', night: 'Night', strait: 'Strait', big: 'Big', flap: 'Board', kopi: 'Kopi', stamp: 'Stamps', festive: 'Festive' },
};
export type ShareWords = typeof en;

const ms: ShareWords = {
  sendLink: 'Hantar pautan', sharePicture: 'Kongsi gambar', sheetTitle: 'Kongsi gambar', sheetTimes: 'Masa hari ini', sheetTrip: 'Lintasan saya',
  lookLabel: 'Gaya', making: 'Sedang dibuat…', noPicture: 'Tiada gambar buat masa ini: masa belum dikemas kini. Cuba lagi sebentar lagi.', saveToPhone: 'Simpan ke telefon',
  tripNotice: 'Gambar ini menunjukkan di mana crosslah! kali terakhir melihat anda dan bila. Tiada apa-apa keluar dari telefon anda melainkan anda berkongsi.',
  lookNames: { classic: 'Klasik', night: 'Papan malam', strait: 'Peta selat', big: 'Nombor besar', flap: 'Papan berlepas', kopi: 'Papan kopi', stamp: 'Pasport', festive: 'Perayaan' },
  lookShort: { classic: 'Klasik', night: 'Malam', strait: 'Selat', big: 'Besar', flap: 'Papan', kopi: 'Kopi', stamp: 'Cop', festive: 'Perayaan' },
};

const zh: ShareWords = {
  sendLink: '发送链接', sharePicture: '分享图片', sheetTitle: '分享图片', sheetTimes: '今日时间', sheetTrip: '我的过关',
  lookLabel: '样式', making: '正在生成…', noPicture: '暂时无法生成图片：时间还没更新，请稍后再试。', saveToPhone: '存到手机',
  tripNotice: '图片会显示 crosslah! 最后一次看到你的地点和时间。除非你分享，否则不会离开你的手机。',
  lookNames: { classic: '经典', night: '夜间看板', strait: '海峡地图', big: '大数字', flap: '离境看板', kopi: '咖啡店看板', stamp: '护照', festive: '节日' },
  lookShort: { classic: '经典', night: '夜间', strait: '海峡', big: '大字', flap: '看板', kopi: '咖啡店', stamp: '盖章', festive: '节日' },
};

const ta: ShareWords = {
  sendLink: 'இணைப்பை அனுப்பு', sharePicture: 'படத்தைப் பகிர்', sheetTitle: 'படத்தைப் பகிர்', sheetTimes: 'இன்றைய நேரங்கள்', sheetTrip: 'என் கடப்பு',
  lookLabel: 'தோற்றம்', making: 'உருவாக்கப்படுகிறது…', noPicture: 'இப்போது படம் இல்லை: நேரங்கள் புதுப்பிக்கப்படவில்லை. சற்று நேரத்தில் மீண்டும் முயலவும்.', saveToPhone: 'தொலைபேசியில் சேமி',
  tripNotice: 'crosslah! உங்களைக் கடைசியாக எங்கே, எப்போது பார்த்தது என்பதைப் படம் காட்டும். நீங்கள் பகிரும் வரை எதுவும் உங்கள் தொலைபேசியை விட்டு வெளியேறாது.',
  lookNames: { classic: 'கிளாசிக்', night: 'இரவுப் பலகை', strait: 'நீரிணை வரைபடம்', big: 'பெரிய எண்', flap: 'புறப்பாடு பலகை', kopi: 'கோப்பி பலகை', stamp: 'கடவுச்சீட்டு', festive: 'பண்டிகை' },
  lookShort: { classic: 'கிளாசிக்', night: 'இரவு', strait: 'நீரிணை', big: 'பெரிது', flap: 'பலகை', kopi: 'கோப்பி', stamp: 'முத்திரை', festive: 'பண்டிகை' },
};

export const SHARE_WORDS: Record<Lang, ShareWords> = { en, ms, zh, ta };
