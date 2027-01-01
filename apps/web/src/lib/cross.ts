// "Before you cross": the rules for each way across, in plain words, each with its official page. Rules only, no amounts
// (fees and fines change; the official page has them). Checked 18 Dec 2026; MDAC and Singapore VEP checked again 1 Jan 2027.
import type { Lang } from './i18n';

const SRC = {
  tank: 'https://www.ica.gov.sg/enter-depart/checkpoints/three-quarter_tank_rule',
  customsRules: 'https://www.customs.gov.sg/at-customs/travel-rules-and-penalties/',
  customsDuty: 'https://www.customs.gov.sg/at-customs/arriving-in-singapore/duty-free-concession-gst-relief/',
  vepMy: 'https://vep.jpj.gov.my',
  // Singapore's MFA page: it names Singaporeans, and both places to submit (the MyNIISe app, Malaysia's immigration website)
  mdac: 'https://www.mfa.gov.sg/travelling-overseas/travel-advisories-notices-and-visa-information/malaysia/',
  sgac: 'https://www.ica.gov.sg/news-and-publications/newsroom/media-release/reminder-to-all-travellers-including-singapore-residents-to-submit-sg-arrival-card-prior-to-arrival-in-singapore',
  vepSg: 'https://www.lta.gov.sg/content/ltagov/en/newsroom/2026/2/news-releases/updates-foreign-registered-vehicles-entering-singapore.html',
} as const;

export type Rule = { text: string; src?: keyof typeof SRC; note?: boolean };
export type Group = { h: string; rules: Rule[] };
export type CrossDoc = { tabJb: string; tabSg: string; source: string; foot: string; toJb: Group[]; toSg: Group[] };

export const srcUrl = (k: keyof typeof SRC) => SRC[k];

const en: CrossDoc = {
  tabJb: 'To JB', tabSg: 'To Singapore', source: 'Official page',
  foot: 'A short reminder, not legal advice. Rules change: the official pages have the details and the current fees.',
  toJb: [
    { h: 'Everyone', rules: [
      { text: 'Passport valid for at least 6 months. On the Singapore side you can clear with MyICA QR codes instead.' },
      { text: 'Foreign visitors, including Singapore PRs and work-pass holders without a Malaysian passport, must submit the Malaysia Digital Arrival Card (MDAC) within 3 days before arriving. Since 1 January 2027 Singapore citizens visiting Malaysia need it too, even for a day trip.', src: 'mdac' },
    ] },
    { h: 'Singapore car or motorbike', rules: [
      { text: 'Fuel tank at least ¾ full when you leave Singapore (petrol, diesel and CNG). Otherwise you can be fined and turned back.', src: 'tank' },
      { text: 'Malaysia VEP: register your vehicle and fit the RFID tag before you go.', src: 'vepMy' },
      { text: 'Cars pay a road charge each time they enter Malaysia, from the Touch ’n Go eWallet linked to the VEP tag. Motorbikes do not.', src: 'vepMy' },
      { text: 'Driving licence, and insurance that covers Malaysia.' },
      { text: 'Good to know: foreign-registered cars cannot buy RON95 petrol in Malaysia.', note: true },
    ] },
  ],
  toSg: [
    { h: 'Everyone', rules: [
      { text: 'Visitors submit the SG Arrival Card before arriving. Singapore citizens, PRs and long-term pass holders do not need it at Woodlands or Tuas.', src: 'sgac' },
      { text: 'Clear with MyICA QR codes or your passport. First-time visitors, or anyone using a different passport from last time, show the passport.' },
      { text: 'No duty-free alcohol when arriving from Malaysia. All cigarettes and tobacco must be declared and taxed; vapes are banned. Declare in the Customs@SG app or at the Red Channel.', src: 'customsDuty' },
    ] },
    { h: 'Malaysian car or motorbike', rules: [
      { text: 'An Autopass card and an approved Singapore VEP. Without a valid VEP you are turned back, and visitors need it before they can submit the SG Arrival Card.', src: 'vepSg' },
      { text: 'Road tax and insurance valid for your whole stay.' },
      { text: 'Good to know: since 1 January 2027 Singapore’s VEP has no free days or free hours on weekdays. Weekends and Singapore public holidays stay free. Without an OBU you also pay a flat ERP fee on days when ERP runs.', src: 'vepSg', note: true },
    ] },
    { h: 'Singapore car coming home', rules: [
      { text: 'The customs rules above apply. Unpaid Malaysian VEP fines can stop you leaving Malaysia.', src: 'customsRules' },
    ] },
  ],
};

const ms: CrossDoc = {
  tabJb: 'Ke JB', tabSg: 'Ke Singapura', source: 'Laman rasmi',
  foot: 'Peringatan ringkas, bukan nasihat undang-undang. Peraturan boleh berubah: laman rasmi ada butiran dan bayaran terkini.',
  toJb: [
    { h: 'Semua orang', rules: [
      { text: 'Pasport sah sekurang-kurangnya 6 bulan. Di sebelah Singapura anda boleh guna kod QR MyICA.' },
      { text: 'Pelawat asing, termasuk PR dan pemegang pas kerja Singapura yang tiada pasport Malaysia, perlu menghantar Kad Ketibaan Digital Malaysia (MDAC) dalam tempoh 3 hari sebelum tiba. Sejak 1 Januari 2027 warganegara Singapura yang melawat Malaysia juga memerlukannya, walaupun untuk perjalanan sehari.', src: 'mdac' },
    ] },
    { h: 'Kereta atau motosikal Singapura', rules: [
      { text: 'Tangki minyak sekurang-kurangnya ¾ penuh semasa meninggalkan Singapura (petrol, diesel dan CNG). Jika tidak, anda boleh didenda dan disuruh berpatah balik.', src: 'tank' },
      { text: 'VEP Malaysia: daftar kenderaan dan pasang tag RFID sebelum pergi.', src: 'vepMy' },
      { text: 'Kereta membayar caj jalan setiap kali masuk ke Malaysia, daripada e-dompet Touch ’n Go yang dipautkan pada tag VEP. Motosikal tidak.', src: 'vepMy' },
      { text: 'Lesen memandu, dan insurans yang meliputi Malaysia.' },
      { text: 'Untuk makluman: kereta berdaftar asing tidak boleh membeli petrol RON95 di Malaysia.', note: true },
    ] },
  ],
  toSg: [
    { h: 'Semua orang', rules: [
      { text: 'Pelawat menghantar SG Arrival Card sebelum tiba. Warganegara, PR dan pemegang pas jangka panjang Singapura tidak perlu di Woodlands atau Tuas.', src: 'sgac' },
      { text: 'Lepasi imigresen dengan kod QR MyICA atau pasport. Pelawat kali pertama, atau yang guna pasport berbeza, tunjukkan pasport.' },
      { text: 'Tiada arak bebas cukai jika tiba dari Malaysia. Semua rokok dan tembakau mesti diisytihar dan dicukai; vape diharamkan. Isytihar dalam aplikasi Customs@SG atau di Saluran Merah.', src: 'customsDuty' },
    ] },
    { h: 'Kereta atau motosikal Malaysia', rules: [
      { text: 'Kad Autopass dan VEP Singapura yang diluluskan. Tanpa VEP yang sah anda akan disuruh berpatah balik, dan pelawat memerlukannya sebelum menghantar SG Arrival Card.', src: 'vepSg' },
      { text: 'Cukai jalan dan insurans sah sepanjang tempoh anda di sana.' },
      { text: 'Untuk makluman: sejak 1 Januari 2027 VEP Singapura tiada lagi hari percuma atau waktu percuma pada hari bekerja. Hujung minggu dan cuti umum Singapura kekal percuma. Tanpa OBU, anda juga membayar ERP kadar tetap pada hari ERP beroperasi.', src: 'vepSg', note: true },
    ] },
    { h: 'Kereta Singapura pulang', rules: [
      { text: 'Peraturan kastam di atas terpakai. Saman VEP Malaysia yang belum dibayar boleh menghalang anda keluar dari Malaysia.', src: 'customsRules' },
    ] },
  ],
};

const zh: CrossDoc = {
  tabJb: '去新山', tabSg: '回新加坡', source: '官方网页',
  foot: '简短提醒，并非法律意见。规定会变：详情和最新收费以官方网页为准。',
  toJb: [
    { h: '所有人', rules: [
      { text: '护照有效期至少 6 个月。新加坡这边可以用 MyICA 二维码通关。' },
      { text: '外国访客（包括没有马来西亚护照的新加坡永久居民和工作准证持有人）须在抵达前 3 天内提交马来西亚数码入境卡（MDAC）。自 2027 年 1 月 1 日起，到访马来西亚的新加坡公民也需要提交，当天来回也一样。', src: 'mdac' },
    ] },
    { h: '新加坡车辆或摩托车', rules: [
      { text: '离开新加坡时油箱至少四分之三满（汽油、柴油和天然气）。否则可能被罚款并被要求掉头。', src: 'tank' },
      { text: '马来西亚 VEP：出发前为车辆注册并装上 RFID 标签。', src: 'vepMy' },
      { text: '汽车每次进入马来西亚都要缴付道路费，从绑定 VEP 标签的 Touch ’n Go 电子钱包扣除。摩托车不用。', src: 'vepMy' },
      { text: '驾照，以及涵盖马来西亚的保险。' },
      { text: '提醒：外国注册车辆不能在马来西亚购买 RON95 汽油。', note: true },
    ] },
  ],
  toSg: [
    { h: '所有人', rules: [
      { text: '访客须在抵达前提交新加坡入境卡（SG Arrival Card）。新加坡公民、永久居民和长期准证持有人在兀兰或大士不需要。', src: 'sgac' },
      { text: '用 MyICA 二维码或护照通关。首次来访者，或这次用的护照与上次不同，须出示护照。' },
      { text: '从马来西亚入境没有免税酒。所有香烟和烟草都须申报并缴税；电子烟禁止。在 Customs@SG 应用或红色通道申报。', src: 'customsDuty' },
    ] },
    { h: '马来西亚车辆或摩托车', rules: [
      { text: '需要 Autopass 卡和已批准的新加坡 VEP。没有有效 VEP 会被要求掉头，访客也须先有 VEP 才能提交入境卡。', src: 'vepSg' },
      { text: '路税和保险在整个停留期间有效。' },
      { text: '提醒：自 2027 年 1 月 1 日起，新加坡 VEP 平日不再有免费天数或免费时段；周末和新加坡公共假期仍免费。没有安装 OBU 的车辆，在 ERP 运作的日子还须付固定的 ERP 费。', src: 'vepSg', note: true },
    ] },
    { h: '新加坡车辆回国', rules: [
      { text: '以上海关规定适用。未缴的马来西亚 VEP 罚款可能令你无法离开马来西亚。', src: 'customsRules' },
    ] },
  ],
};

const ta: CrossDoc = {
  tabJb: 'JB-க்கு', tabSg: 'சிங்கப்பூருக்கு', source: 'அதிகாரப்பூர்வ பக்கம்',
  foot: 'சுருக்கமான நினைவூட்டல், சட்ட ஆலோசனை அல்ல. விதிகள் மாறலாம்: விவரங்களும் தற்போதைய கட்டணங்களும் அதிகாரப்பூர்வ பக்கங்களில் உள்ளன.',
  toJb: [
    { h: 'அனைவரும்', rules: [
      { text: 'குறைந்தது 6 மாதம் செல்லுபடியாகும் கடவுச்சீட்டு. சிங்கப்பூர் பக்கத்தில் MyICA QR குறியீடுகளைப் பயன்படுத்தலாம்.' },
      { text: 'வெளிநாட்டுப் பயணிகள் (மலேசியக் கடவுச்சீட்டு இல்லாத சிங்கப்பூர் PR, வேலை அனுமதி உள்ளவர்கள் உட்பட) வருவதற்கு முன் 3 நாட்களுக்குள் மலேசிய டிஜிட்டல் வருகை அட்டையை (MDAC) சமர்ப்பிக்க வேண்டும். 2027 ஜனவரி 1 முதல் மலேசியா செல்லும் சிங்கப்பூர் குடிமக்களுக்கும் இது தேவை, ஒரு நாள் பயணத்திற்கும் கூட.', src: 'mdac' },
    ] },
    { h: 'சிங்கப்பூர் கார் அல்லது மோட்டார் சைக்கிள்', rules: [
      { text: 'சிங்கப்பூரை விட்டு வெளியேறும்போது எரிபொருள் தொட்டி குறைந்தது ¾ நிரம்பியிருக்க வேண்டும் (பெட்ரோல், டீசல், CNG). இல்லையெனில் அபராதம் விதிக்கப்பட்டு திருப்பி அனுப்பப்படலாம்.', src: 'tank' },
      { text: 'மலேசிய VEP: புறப்படும் முன் வாகனத்தைப் பதிவுசெய்து RFID குறியைப் பொருத்தவும்.', src: 'vepMy' },
      { text: 'கார்கள் மலேசியாவுக்குள் நுழையும் ஒவ்வொரு முறையும் VEP குறியுடன் இணைக்கப்பட்ட Touch ’n Go மின்பணப்பையிலிருந்து சாலைக் கட்டணம் செலுத்தும். மோட்டார் சைக்கிள்களுக்கு இல்லை.', src: 'vepMy' },
      { text: 'ஓட்டுநர் உரிமம், மலேசியாவை உள்ளடக்கிய காப்பீடு.' },
      { text: 'தெரிந்துகொள்ளுங்கள்: வெளிநாட்டில் பதிவுசெய்த கார்கள் மலேசியாவில் RON95 பெட்ரோல் வாங்க முடியாது.', note: true },
    ] },
  ],
  toSg: [
    { h: 'அனைவரும்', rules: [
      { text: 'வருகையாளர்கள் வருவதற்கு முன் SG Arrival Card சமர்ப்பிக்க வேண்டும். சிங்கப்பூர் குடிமக்கள், PR, நீண்டகால அனுமதி உள்ளவர்களுக்கு உட்லண்ட்ஸ் அல்லது துவாஸில் தேவையில்லை.', src: 'sgac' },
      { text: 'MyICA QR குறியீடு அல்லது கடவுச்சீட்டுடன் கடக்கவும். முதல் முறை வருபவர்கள், அல்லது வேறு கடவுச்சீட்டைப் பயன்படுத்துபவர்கள் கடவுச்சீட்டைக் காட்ட வேண்டும்.' },
      { text: 'மலேசியாவிலிருந்து வந்தால் வரியில்லா மதுபானம் இல்லை. எல்லா சிகரெட்டுகளும் புகையிலையும் அறிவிக்கப்பட்டு வரி செலுத்தப்பட வேண்டும்; வேப் தடை. Customs@SG செயலியில் அல்லது சிவப்பு வழியில் அறிவிக்கவும்.', src: 'customsDuty' },
    ] },
    { h: 'மலேசிய கார் அல்லது மோட்டார் சைக்கிள்', rules: [
      { text: 'Autopass அட்டையும் அங்கீகரிக்கப்பட்ட சிங்கப்பூர் VEP-யும் தேவை. செல்லுபடியான VEP இல்லாவிட்டால் திருப்பி அனுப்பப்படுவீர்கள்; வருகையாளர்களுக்கு SG Arrival Card சமர்ப்பிக்கவும் அது தேவை.', src: 'vepSg' },
      { text: 'தங்கும் காலம் முழுவதும் சாலை வரியும் காப்பீடும் செல்லுபடியாக இருக்க வேண்டும்.' },
      { text: 'தெரிந்துகொள்ளுங்கள்: 2027 ஜனவரி 1 முதல் சிங்கப்பூர் VEP-க்கு வார நாட்களில் இலவச நாட்களோ இலவச நேரமோ இல்லை. வார இறுதியும் சிங்கப்பூர் பொது விடுமுறைகளும் இலவசமாகவே இருக்கும். OBU இல்லாவிட்டால் ERP இயங்கும் நாட்களில் நிலையான ERP கட்டணமும் செலுத்த வேண்டும்.', src: 'vepSg', note: true },
    ] },
    { h: 'வீடு திரும்பும் சிங்கப்பூர் கார்', rules: [
      { text: 'மேலே உள்ள சுங்க விதிகள் பொருந்தும். செலுத்தப்படாத மலேசிய VEP அபராதங்கள் மலேசியாவை விட்டு வெளியேறுவதைத் தடுக்கலாம்.', src: 'customsRules' },
    ] },
  ],
};

export const CROSS: Record<Lang, CrossDoc> = { en, ms, zh, ta };
