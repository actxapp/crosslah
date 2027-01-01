// The words of the guide pages (v2.1.0). Rules for crossing come from lib/cross.ts and the walking advice from lib/i18n.ts, so a
// correction there is a correction here. Minutes and hours are never written here: say.ts makes those sentences from the figures.
import { DICTS, type Lang } from '../lib/i18n';
import type { Kind, Way } from './figures';
import type { GuideId } from './pages';
import type { Road } from './say';

export type GuideWords = {
  title: string; desc: string; h1: string;
  /** a short part about the crossing itself; the walking page adds the app's own words on the route */
  about?: { h: string; p: string[] };
  hoursH: string;
  /** "Woodlands or Tuas …?" */
  vsH?: string;
  goH: string;
  qH: string; qs: { q: string; a: string }[];
};
export type Common = {
  langName: string;
  open: string; free: string; home: string;
  toJb: string; toSg: string; min: string; jb: string; sg: string;
  hour: string; kind: Record<Kind, string>; kindShort: Record<Kind, string>; kindOne: Record<Kind, string>;
  road: Record<Road, string>;
  /** the other end of each road, and the two directions as chart headings */
  toJbFrom: Record<Road, string>; toSgFrom: Record<Road, string>;
  way: Record<Way, string>;
  asOf: (way: Way | null, clock: string, day: string) => string;
  openNow: string; lead0: string; tail: string;
  hoursP: (way: Way, road: Road | null, limit: number) => string;
  limit: (n: number) => string;
  every: string; noDays: string;
  records: (from: string, to: string, work: number, off: number) => string; school: string;
  waysH: string; vsP: string; backH: string; goList: string;
  more: string; link: Record<GuideId, string>; how: string; seePlan: string;
};

const en: { common: Common; pages: Record<GuideId, GuideWords> } = {
  common: {
    langName: 'English',
    open: 'See live times', free: 'Free, no sign-up', home: 'crosslah! home',
    toJb: 'To JB', toSg: 'To Singapore', min: 'min', jb: 'Johor Bahru', sg: 'Singapore',
    hour: 'Hour', kind: { work: 'working days', off: 'weekends and holidays' }, kindShort: { work: 'Working days', off: 'Weekend' }, kindOne: { work: 'working day', off: 'weekend or holiday' },
    road: { causeway: 'Causeway', second_link: 'Second Link' },
    toJbFrom: { causeway: 'Woodlands to JB', second_link: 'Tuas to JB' }, toSgFrom: { causeway: 'JB to Woodlands', second_link: 'JB to Tuas' },
    way: { car: 'Car', moto: 'Motorbike', bus: 'Bus', walk: 'Walking' },
    asOf: (w, clock, day) => `Estimated ${w ? `${{ car: 'car', moto: 'motorbike', bus: 'bus', walk: 'walking' }[w]} ` : ''}times at ${clock}, ${day}. This page updates every hour; the app updates every minute.`,
    openNow: 'Open the app for the time right now.',
    lead0: 'crosslah! estimates the time at both checkpoints, both ways, every minute.',
    tail: 'See every hour of the day, both ways.',
    hoursP: (w, r, n) => `Usual ${{ car: 'car', moto: 'motorbike', bus: 'bus', walk: 'walking' }[w]} time ${r ? `over the ${r === 'causeway' ? 'Causeway' : 'Second Link'} ` : ''}for each hour of the day, in minutes. Bars that reach the dashed line take ${n === 60 ? 'an hour' : `${n} minutes`} or more.`,
    limit: (n) => `${n} min`,
    every: 'See every hour in minutes', noDays: 'We need a few more days before we can show this.',
    records: (from, to, work, off) => `The middle value of our hourly estimates, ${from} to ${to}: ${work} working ${work === 1 ? 'day' : 'days'}, ${off} weekend ${off === 1 ? 'day or holiday' : 'days or holidays'}.`,
    school: 'This was a school holiday period; ordinary weeks can differ.',
    waysH: 'Every way to cross, right now', vsP: 'Usual times at the hour when the Causeway is busiest. The drive to each checkpoint is not counted.',
    backH: 'Coming back into Singapore', goList: 'What to bring and know before you cross',
    more: 'More guides', how: 'How we estimate', seePlan: 'See the days ahead in Plan',
    link: DICTS.en.guides,
  },
  pages: {
    causeway: {
      title: 'Woodlands Checkpoint jam now: Causeway times both ways',
      desc: 'How long it takes to cross the Causeway at Woodlands now, to JB and to Singapore, by car, motorbike, bus and on foot, and the hours when it is quickest.',
      h1: 'How long is the Causeway jam now?',
      about: { h: 'About the Causeway', p: ['The Causeway is the road across the water, about 1 km long, from Woodlands Checkpoint in Singapore to the checkpoint in the centre of Johor Bahru (BSI). It is open day and night, and it is the only one of the two crossings with a footpath.'] },
      hoursH: 'The best hours at Woodlands', goH: 'Before you cross', qH: 'Questions about the Causeway',
      qs: [
        { q: 'Is the Causeway or the Second Link quicker?', a: 'It changes by the hour. At busy hours to JB the Second Link is often quicker to cross; at quiet hours it is usually the Causeway. Getting to each checkpoint is not counted, so add your own drive.' },
        { q: 'Can I walk across?', a: 'Yes. You clear immigration in the bus hall like bus riders and follow the footpath. The walking guide has the time and how to stay safe.' },
        { q: 'What does the time include?', a: 'The last stretch of road before the first checkpoint, both checkpoints and the Causeway itself. For buses and walking it is from checkpoint to checkpoint.' },
        { q: 'Are these times measured?', a: 'No, they are estimates. They are worked out from LTA road speeds, checkpoint cameras and buses on the bridge. Treat them as a guide.' },
      ],
    },
    'second-link': {
      title: 'Tuas Second Link now: crossing times both ways',
      desc: 'How long it takes to cross the Second Link at Tuas now, to JB and to Singapore, by car, motorbike and bus, and when it is quicker than the Causeway.',
      h1: 'How long is the Second Link jam now?',
      about: { h: 'About the Second Link', p: ['The Second Link is the bridge of about 2 km between Tuas Checkpoint in the west of Singapore and the Sultan Abu Bakar Complex (KSAB) in Johor. It is open day and night. You cannot walk across it.'] },
      hoursH: 'The best hours at Tuas', goH: 'Before you cross', qH: 'Questions about the Second Link',
      qs: [
        { q: 'When is the Second Link worth the longer drive?', a: 'At the busy hours to JB it is often quicker to cross than the Causeway. But from the east or the centre of Singapore it takes longer to reach, and our time does not count that drive. Add it before you choose.' },
        { q: 'Can I walk across?', a: 'No. Only the Causeway has a footpath. Here you need a car, a motorbike or a bus.' },
        { q: 'What does the time include?', a: 'The last stretch of road before the first checkpoint, both checkpoints and the bridge. For buses it is from checkpoint to checkpoint.' },
        { q: 'Are these times measured?', a: 'No, they are estimates. They are worked out from LTA road speeds, checkpoint cameras and buses. Treat them as a guide.' },
      ],
    },
    drive: {
      title: 'Driving to JB: how long at Woodlands and Tuas',
      desc: 'How long it takes to drive to JB and back at Woodlands and Tuas now, the best hours to go on working days and weekends, and what to prepare.',
      h1: 'How long to drive to JB?',
      hoursH: 'The best hours to drive', vsH: 'Woodlands or Tuas by car?', goH: 'Before you drive to JB', qH: 'Questions drivers ask',
      qs: [
        { q: 'What does the time include?', a: 'The last stretch of road before the first checkpoint, both checkpoints and the bridge. The drive from your home and the drive on into town are not counted.' },
        { q: 'Are these times measured?', a: 'No, they are estimates. They are worked out from LTA road speeds, checkpoint cameras and buses on the bridge. Treat them as a guide.' },
        { q: 'How do I check before I leave?', a: 'Open crosslah! and choose Car. It shows both crossings, both ways, with the checkpoint cameras.' },
      ],
    },
    motorbike: {
      title: 'Motorbike to JB: how long at Woodlands and Tuas',
      desc: 'How long it takes to cross to JB and back by motorbike at Woodlands and Tuas now, the best hours to ride, and what to prepare.',
      h1: 'How long to cross to JB by motorbike?',
      hoursH: 'The best hours to ride', vsH: 'Woodlands or Tuas on a motorbike?', goH: 'Before you ride to JB', qH: 'Questions riders ask',
      qs: [
        { q: 'Is a motorbike faster than a car?', a: 'Usually, yes. Motorbikes have their own lanes at the checkpoints, so our estimate counts less waiting time for them than for cars.' },
        { q: 'Are these times measured at the motorbike lanes?', a: 'No. They are worked out from road speeds, checkpoint cameras and buses on the bridge, then adjusted for motorbikes. Treat them as a guide.' },
        { q: 'How do I check before I leave?', a: 'Open crosslah! and choose Motorbike. It shows both crossings, both ways, with the checkpoint cameras.' },
      ],
    },
    walk: {
      title: 'Walking to JB: how long it takes over the Causeway',
      desc: 'How long it takes to walk to JB over the Causeway now, with the queues at both checkpoints, the best hours to go and how to stay safe on foot.',
      h1: 'How long to walk to JB?', about: { h: 'How the walk works', p: [] },
      hoursH: 'The best hours to walk', goH: 'Before you walk to JB', qH: 'Questions walkers ask',
      qs: [
        { q: 'Can I walk over the Second Link too?', a: 'No. Only the Causeway has a footpath.' },
        { q: 'Is walking faster than the bus?', a: 'Sometimes. You save the wait for the next bus and the bus queue on the bridge, but the checkpoint queues are the same. Compare the two in the app before you start.' },
        { q: 'Are the queues measured?', a: 'No, they are estimates, the same as for buses, because walkers use the same hall. The walk itself is counted at a normal pace.' },
      ],
    },
    bus: {
      title: 'Bus to JB: queue and crossing time at both checkpoints',
      desc: 'How long it takes to cross to JB and back by bus at Woodlands and Tuas now: both checkpoint queues, the wait for the next bus and the ride.',
      h1: 'How long to cross to JB by bus?',
      hoursH: 'The best hours by bus', vsH: 'Woodlands or Tuas by bus?', goH: 'Before you take the bus to JB', qH: 'Questions bus riders ask',
      qs: [
        { q: 'What does the time include?', a: 'From checkpoint to checkpoint: the first queue, the wait at its bus bay, the ride over the bridge and the second queue. Getting to the checkpoint and the ride on afterwards are not counted.' },
        { q: 'Do I get off at the checkpoints?', a: 'Yes, at both. Take all your things with you, clear immigration, then board the next bus. Keep your ticket or card for it.' },
        { q: 'Are these times measured?', a: 'No, they are estimates. They are worked out from bus positions, operator and LTA data, and queue times people share. Treat them as a guide.' },
        { q: 'Which buses can I take?', a: 'The app lists the cross-border buses at each stop, with live arrival times where the operator or LTA gives them.' },
      ],
    },
    'best-time': {
      title: 'Best time to go to JB: every hour, weekday and weekend',
      desc: 'The quickest and slowest hours to cross to JB and back to Singapore, hour by hour, on working days, weekends and holidays, at Woodlands and Tuas.',
      h1: 'What is the best time to go to JB?',
      hoursH: 'Hour by hour, by car', goH: 'Before you cross', qH: 'Questions about the best time',
      qs: [
        { q: 'Are Fridays and the end of a holiday different?', a: 'Yes. The evening before days off is often busier to JB, and the last evening of a break is often busier back to Singapore. The Plan tab in the app shows these days on their own.' },
        { q: 'Are the hours the same by motorbike, bus and on foot?', a: 'The busy hours are mostly the same, the minutes are not. Each way to cross has its own guide with its own hours.' },
        { q: 'How are the usual hours worked out?', a: 'We keep our own estimate for every hour and take the middle value of the last six weeks. They are estimates, not measured times.' },
      ],
    },
  },
};

const ms: typeof en = {
  common: {
    langName: 'Melayu',
    open: 'Lihat masa langsung', free: 'Percuma, tanpa daftar', home: 'Laman utama crosslah!',
    toJb: 'Ke JB', toSg: 'Ke Singapura', min: 'min', jb: 'Johor Bahru', sg: 'Singapura',
    hour: 'Jam', kind: { work: 'hari bekerja', off: 'hujung minggu dan cuti' }, kindShort: { work: 'Hari bekerja', off: 'Hujung minggu' }, kindOne: { work: 'hari bekerja', off: 'hujung minggu atau cuti' },
    road: { causeway: 'Tambak', second_link: 'Laluan Kedua' },
    toJbFrom: { causeway: 'Woodlands ke JB', second_link: 'Tuas ke JB' }, toSgFrom: { causeway: 'JB ke Woodlands', second_link: 'JB ke Tuas' },
    way: { car: 'Kereta', moto: 'Motosikal', bus: 'Bas', walk: 'Berjalan kaki' },
    asOf: (w, clock, day) => `Anggaran masa${w ? ` ${{ car: 'kereta', moto: 'motosikal', bus: 'bas', walk: 'berjalan kaki' }[w]}` : ''} pada ${clock}, ${day}. Halaman ini dikemas kini setiap jam; aplikasi setiap minit.`,
    openNow: 'Buka aplikasi untuk masa sekarang.',
    lead0: 'crosslah! menganggar masa di kedua-dua pusat pemeriksaan, kedua-dua arah, setiap minit.',
    tail: 'Lihat setiap jam dalam sehari, kedua-dua arah.',
    hoursP: (w, r, n) => `Masa biasa ${{ car: 'kereta', moto: 'motosikal', bus: 'bas', walk: 'berjalan kaki' }[w]}${r ? ` melalui ${r === 'causeway' ? 'Tambak' : 'Laluan Kedua'}` : ''} bagi setiap jam, dalam minit. Bar yang mencecah garis putus-putus mengambil ${n === 60 ? 'sejam' : `${n} minit`} atau lebih.`,
    limit: (n) => `${n} min`,
    every: 'Lihat setiap jam dalam minit', noDays: 'Kami perlukan beberapa hari lagi sebelum boleh memaparkannya.',
    records: (from, to, work, off) => `Nilai tengah anggaran setiap jam kami, ${from} hingga ${to}: ${work} hari bekerja, ${off} hari hujung minggu atau cuti.`,
    school: 'Ini tempoh cuti sekolah; minggu biasa mungkin berbeza.',
    waysH: 'Semua cara merentas, sekarang', vsP: 'Masa biasa pada jam Tambak paling sesak. Perjalanan ke setiap pusat pemeriksaan tidak dikira.',
    backH: 'Balik ke Singapura', goList: 'Apa yang perlu dibawa dan diketahui sebelum merentas',
    more: 'Panduan lain', how: 'Cara kami menganggar (Inggeris)', seePlan: 'Lihat hari-hari akan datang dalam Rancang',
    link: DICTS.ms.guides,
  },
  pages: {
    causeway: {
      title: 'Jem di Woodlands sekarang: masa Tambak dua arah',
      desc: 'Berapa lama merentas Tambak di Woodlands sekarang, ke JB dan ke Singapura, dengan kereta, motosikal, bas dan berjalan kaki, serta waktu paling cepat.',
      h1: 'Berapa lama jem di Tambak sekarang?',
      about: { h: 'Tentang Tambak', p: ['Tambak ialah jalan merentas laut sepanjang kira-kira 1 km, dari Pusat Pemeriksaan Woodlands di Singapura ke pusat pemeriksaan di tengah bandar Johor Bahru (BSI). Ia dibuka siang dan malam, dan hanya laluan ini ada laluan pejalan kaki.'] },
      hoursH: 'Waktu terbaik di Woodlands', goH: 'Sebelum merentas', qH: 'Soalan tentang Tambak',
      qs: [
        { q: 'Tambak atau Laluan Kedua, mana lebih cepat?', a: 'Ia berubah setiap jam. Pada waktu sesak ke JB, Laluan Kedua selalunya lebih cepat; pada waktu lengang, biasanya Tambak. Perjalanan ke pusat pemeriksaan tidak dikira, jadi tambah masa memandu anda sendiri.' },
        { q: 'Bolehkah saya berjalan kaki?', a: 'Boleh. Lepasi imigresen di dewan bas seperti penumpang bas dan ikut laluan pejalan kaki. Panduan berjalan kaki ada masa dan cara untuk selamat.' },
        { q: 'Apakah yang termasuk dalam masa ini?', a: 'Bahagian akhir jalan sebelum pusat pemeriksaan pertama, kedua-dua pusat pemeriksaan dan Tambak itu sendiri. Untuk bas dan berjalan kaki, masa dikira dari pemeriksaan ke pemeriksaan.' },
        { q: 'Adakah masa ini diukur?', a: 'Tidak, ia anggaran. Ia dikira daripada kelajuan jalan LTA, kamera pusat pemeriksaan dan bas di jambatan. Gunakan sebagai panduan.' },
      ],
    },
    'second-link': {
      title: 'Laluan Kedua Tuas sekarang: masa merentas dua arah',
      desc: 'Berapa lama merentas Laluan Kedua di Tuas sekarang, ke JB dan ke Singapura, dengan kereta, motosikal dan bas, dan bila ia lebih cepat daripada Tambak.',
      h1: 'Berapa lama jem di Laluan Kedua sekarang?',
      about: { h: 'Tentang Laluan Kedua', p: ['Laluan Kedua ialah jambatan kira-kira 2 km antara Pusat Pemeriksaan Tuas di barat Singapura dengan Kompleks Sultan Abu Bakar (KSAB) di Johor. Ia dibuka siang dan malam. Anda tidak boleh berjalan kaki di sini.'] },
      hoursH: 'Waktu terbaik di Tuas', goH: 'Sebelum merentas', qH: 'Soalan tentang Laluan Kedua',
      qs: [
        { q: 'Bila Laluan Kedua berbaloi walaupun lebih jauh?', a: 'Pada waktu sesak ke JB, ia selalunya lebih cepat daripada Tambak. Tetapi dari timur atau tengah Singapura ia lebih jauh, dan perjalanan itu tidak dikira dalam masa kami. Tambah masa itu sebelum memilih.' },
        { q: 'Bolehkah saya berjalan kaki?', a: 'Tidak. Hanya Tambak ada laluan pejalan kaki. Di sini anda perlukan kereta, motosikal atau bas.' },
        { q: 'Apakah yang termasuk dalam masa ini?', a: 'Bahagian akhir jalan sebelum pusat pemeriksaan pertama, kedua-dua pusat pemeriksaan dan jambatan. Untuk bas, masa dikira dari pemeriksaan ke pemeriksaan.' },
        { q: 'Adakah masa ini diukur?', a: 'Tidak, ia anggaran. Ia dikira daripada kelajuan jalan LTA, kamera pusat pemeriksaan dan bas. Gunakan sebagai panduan.' },
      ],
    },
    drive: {
      title: 'Memandu ke JB: berapa lama di Woodlands dan Tuas',
      desc: 'Berapa lama memandu ke JB dan balik melalui Woodlands dan Tuas sekarang, waktu terbaik pada hari bekerja dan hujung minggu, dan persediaan anda.',
      h1: 'Berapa lama memandu ke JB?',
      hoursH: 'Waktu terbaik untuk memandu', vsH: 'Woodlands atau Tuas dengan kereta?', goH: 'Sebelum memandu ke JB', qH: 'Soalan pemandu',
      qs: [
        { q: 'Apakah yang termasuk dalam masa ini?', a: 'Bahagian akhir jalan sebelum pusat pemeriksaan pertama, kedua-dua pusat pemeriksaan dan jambatan. Perjalanan dari rumah dan perjalanan seterusnya ke bandar tidak dikira.' },
        { q: 'Adakah masa ini diukur?', a: 'Tidak, ia anggaran. Ia dikira daripada kelajuan jalan LTA, kamera pusat pemeriksaan dan bas di jambatan. Gunakan sebagai panduan.' },
        { q: 'Bagaimana menyemak sebelum bertolak?', a: 'Buka crosslah! dan pilih Kereta. Kedua-dua laluan dan kedua-dua arah dipaparkan, bersama kamera pusat pemeriksaan.' },
      ],
    },
    motorbike: {
      title: 'Motosikal ke JB: berapa lama di Woodlands dan Tuas',
      desc: 'Berapa lama merentas ke JB dan balik dengan motosikal di Woodlands dan Tuas sekarang, waktu terbaik untuk menunggang, dan persediaan anda.',
      h1: 'Berapa lama naik motosikal ke JB?',
      hoursH: 'Waktu terbaik untuk menunggang', vsH: 'Woodlands atau Tuas dengan motosikal?', goH: 'Sebelum menunggang ke JB', qH: 'Soalan penunggang',
      qs: [
        { q: 'Adakah motosikal lebih cepat daripada kereta?', a: 'Biasanya ya. Motosikal ada lorong sendiri di pusat pemeriksaan, jadi anggaran kami mengira masa menunggu yang lebih singkat berbanding kereta.' },
        { q: 'Adakah masa ini diukur di lorong motosikal?', a: 'Tidak. Ia dikira daripada kelajuan jalan, kamera pusat pemeriksaan dan bas di jambatan, kemudian dilaraskan untuk motosikal. Gunakan sebagai panduan.' },
        { q: 'Bagaimana menyemak sebelum bertolak?', a: 'Buka crosslah! dan pilih Motosikal. Kedua-dua laluan dan kedua-dua arah dipaparkan, bersama kamera pusat pemeriksaan.' },
      ],
    },
    walk: {
      title: 'Berjalan kaki ke JB: berapa lama melalui Tambak',
      desc: 'Berapa lama berjalan kaki ke JB melalui Tambak sekarang, dengan barisan di kedua-dua pusat pemeriksaan, waktu terbaik dan cara untuk selamat.',
      h1: 'Berapa lama berjalan kaki ke JB?', about: { h: 'Cara berjalan kaki merentas', p: [] },
      hoursH: 'Waktu terbaik untuk berjalan kaki', goH: 'Sebelum berjalan kaki ke JB', qH: 'Soalan pejalan kaki',
      qs: [
        { q: 'Bolehkah saya berjalan di Laluan Kedua juga?', a: 'Tidak. Hanya Tambak ada laluan pejalan kaki.' },
        { q: 'Adakah berjalan kaki lebih cepat daripada bas?', a: 'Kadangkala. Anda tidak perlu menunggu bas seterusnya dan tidak tersekat dalam barisan bas di jambatan, tetapi barisan pusat pemeriksaan sama. Bandingkan kedua-duanya dalam aplikasi sebelum bermula.' },
        { q: 'Adakah barisan ini diukur?', a: 'Tidak, ia anggaran, sama seperti untuk bas, kerana pejalan kaki menggunakan dewan yang sama. Masa berjalan dikira pada kelajuan biasa.' },
      ],
    },
    bus: {
      title: 'Bas ke JB: masa beratur dan merentas di dua laluan',
      desc: 'Berapa lama merentas ke JB dan balik dengan bas di Woodlands dan Tuas sekarang: kedua-dua barisan pemeriksaan, menunggu bas seterusnya dan perjalanan.',
      h1: 'Berapa lama naik bas ke JB?',
      hoursH: 'Waktu terbaik dengan bas', vsH: 'Woodlands atau Tuas dengan bas?', goH: 'Sebelum naik bas ke JB', qH: 'Soalan penumpang bas',
      qs: [
        { q: 'Apakah yang termasuk dalam masa ini?', a: 'Dari pemeriksaan ke pemeriksaan: barisan pertama, menunggu di teluk bas, perjalanan di jambatan dan barisan kedua. Perjalanan ke pusat pemeriksaan dan perjalanan selepasnya tidak dikira.' },
        { q: 'Perlukah saya turun di pusat pemeriksaan?', a: 'Ya, di kedua-duanya. Bawa semua barang anda, lepasi imigresen, kemudian naik bas seterusnya. Simpan tiket atau kad anda.' },
        { q: 'Adakah masa ini diukur?', a: 'Tidak, ia anggaran. Ia dikira daripada kedudukan bas, data pengendali dan LTA, serta masa beratur yang dikongsi orang ramai. Gunakan sebagai panduan.' },
        { q: 'Bas mana yang boleh saya naiki?', a: 'Aplikasi menyenaraikan bas rentas sempadan di setiap hentian, dengan masa ketibaan langsung jika pengendali atau LTA memberikannya.' },
      ],
    },
    'best-time': {
      title: 'Waktu terbaik ke JB: setiap jam, hari bekerja dan cuti',
      desc: 'Waktu paling cepat dan paling perlahan ke JB dan balik ke Singapura, jam demi jam, pada hari bekerja, hujung minggu dan cuti, di Woodlands dan Tuas.',
      h1: 'Bilakah waktu terbaik ke JB?',
      hoursH: 'Jam demi jam, dengan kereta', goH: 'Sebelum merentas', qH: 'Soalan tentang waktu terbaik',
      qs: [
        { q: 'Adakah hari Jumaat dan hujung cuti berbeza?', a: 'Ya. Petang sebelum hari cuti selalunya lebih sesak ke JB, dan malam terakhir cuti selalunya lebih sesak balik ke Singapura. Tab Rancang dalam aplikasi menunjukkan hari-hari ini secara berasingan.' },
        { q: 'Adakah waktunya sama untuk motosikal, bas dan berjalan kaki?', a: 'Waktu sesak kebanyakannya sama, tetapi minitnya tidak. Setiap cara merentas ada panduan dan waktunya sendiri.' },
        { q: 'Bagaimana waktu biasa dikira?', a: 'Kami menyimpan anggaran kami sendiri bagi setiap jam dan mengambil nilai tengah enam minggu terakhir. Ia anggaran, bukan masa yang diukur.' },
      ],
    },
  },
};

const zh: typeof en = {
  common: {
    langName: '中文',
    open: '查看实时时间', free: '免费，无需注册', home: 'crosslah! 首页',
    toJb: '去新山', toSg: '回新加坡', min: '分钟', jb: '新山', sg: '新加坡',
    hour: '时间', kind: { work: '工作日', off: '周末和假日' }, kindShort: { work: '工作日', off: '周末' }, kindOne: { work: '工作日', off: '周末或假日' },
    road: { causeway: '长堤', second_link: '第二通道' },
    toJbFrom: { causeway: '兀兰去新山', second_link: '大士去新山' }, toSgFrom: { causeway: '新山回兀兰', second_link: '新山回大士' },
    way: { car: '汽车', moto: '摩托车', bus: '巴士', walk: '步行' },
    asOf: (w, clock, day) => `${day}${clock} 的${w ? { car: '汽车', moto: '摩托车', bus: '巴士', walk: '步行' }[w] : ''}估计时间。本页每小时更新，应用每分钟更新。`,
    openNow: '现在的时间请打开应用查看。',
    lead0: 'crosslah! 每分钟估计两个关卡、两个方向的过关时间。',
    tail: '查看两个方向每个钟点的时间。',
    hoursP: (w, r, n) => `${{ car: '汽车', moto: '摩托车', bus: '巴士', walk: '步行' }[w]}${r ? `走${r === 'causeway' ? '长堤' : '第二通道'}` : ''}在每个钟点的通常时间（分钟）。碰到虚线的柱子表示需要${n === 60 ? '一小时' : ` ${n} 分钟`}或以上。`,
    limit: (n) => `${n} 分钟`,
    every: '查看每个钟点的分钟数', noDays: '还需要多几天的资料才能显示。',
    records: (from, to, work, off) => `我们每小时估计的中间值，${from}至 ${to}：${work} 个工作日，${off} 个周末或假日。`,
    school: '这段时间是学校假期，平常的星期可能不同。',
    waysH: '现在各种过关方式要多久', vsP: '长堤最塞的那个钟点的通常时间。去关卡的路程不算在内。',
    backH: '回新加坡时', goList: '过关前要带什么、要知道什么',
    more: '更多指南', how: '我们如何估计（英文）', seePlan: '在“规划”里看接下来的日子',
    link: DICTS.zh.guides,
  },
  pages: {
    causeway: {
      title: '兀兰关卡现在塞吗？长堤两个方向的过关时间',
      desc: '现在从兀兰走长堤过关要多久：去新山和回新加坡，汽车、摩托车、巴士和步行的估计时间，以及什么时候最快。',
      h1: '长堤现在\u200b塞多久？',
      about: { h: '关于长堤', p: ['长堤是一条跨海的路，海面部分约 1 公里，连接新加坡的兀兰关卡和新山市中心的关卡（BSI）。日夜开放，也是两条通道中唯一有人行道的。'] },
      hoursH: '兀兰什么时候最快', goH: '过关之前', qH: '关于长堤的问题',
      qs: [
        { q: '长堤和第二通道，哪个快？', a: '每个钟点都不一样。去新山的繁忙时段，第二通道往往较快；清静的时段通常是长堤较快。去关卡的路程不算在内，请自己加上。' },
        { q: '可以走路过去吗？', a: '可以。像巴士乘客一样在巴士大厅办理出入境，然后沿人行道走。步行指南有时间和安全须知。' },
        { q: '这个时间包括什么？', a: '包括第一个关卡前的最后一段路、两边的关卡和长堤。巴士和步行的时间是从关卡到关卡。' },
        { q: '这些时间是量出来的吗？', a: '不是，是估计。我们根据 LTA 道路车速、关卡摄像头和桥上的巴士推算。请当作参考。' },
      ],
    },
    'second-link': {
      title: '大士第二通道现在塞吗？两个方向的过关时间',
      desc: '现在从大士走第二通道过关要多久：去新山和回新加坡，汽车、摩托车和巴士的估计时间，以及什么时候比长堤快。',
      h1: '第二通道现在\u200b塞多久？',
      about: { h: '关于第二通道', p: ['第二通道是一座约 2 公里的大桥，连接新加坡西部的大士关卡和柔佛的苏丹阿布巴卡综合大厦（KSAB）。日夜开放，不可以步行通过。'] },
      hoursH: '大士什么时候最快', goH: '过关之前', qH: '关于第二通道的问题',
      qs: [
        { q: '什么时候值得绕远走第二通道？', a: '去新山的繁忙时段，过第二通道往往比长堤快。但从新加坡东部或市中心过去较远，这段路不算在我们的时间里。选择之前请加上。' },
        { q: '可以走路过去吗？', a: '不可以。只有长堤有人行道。这里需要汽车、摩托车或巴士。' },
        { q: '这个时间包括什么？', a: '包括第一个关卡前的最后一段路、两边的关卡和大桥。巴士的时间是从关卡到关卡。' },
        { q: '这些时间是量出来的吗？', a: '不是，是估计。我们根据 LTA 道路车速、关卡摄像头和巴士推算。请当作参考。' },
      ],
    },
    drive: {
      title: '开车去新山要多久？兀兰和大士过关时间',
      desc: '现在开车经兀兰或大士去新山、回新加坡要多久，工作日和周末什么时候最快，以及出发前要准备什么。',
      h1: '开车去新山\u200b要多久？',
      hoursH: '什么时候开车最快', vsH: '开车走兀兰还是大士？', goH: '开车去新山之前', qH: '司机常问的问题',
      qs: [
        { q: '这个时间包括什么？', a: '包括第一个关卡前的最后一段路、两边的关卡和大桥。从家里出发和过关后进市区的路程不算在内。' },
        { q: '这些时间是量出来的吗？', a: '不是，是估计。我们根据 LTA 道路车速、关卡摄像头和桥上的巴士推算。请当作参考。' },
        { q: '出发前怎么查看？', a: '打开 crosslah!，选择“汽车”。两个关卡、两个方向都有，还能看关卡摄像头。' },
      ],
    },
    motorbike: {
      title: '骑摩托车去新山要多久？兀兰和大士过关时间',
      desc: '现在骑摩托车经兀兰或大士去新山、回新加坡要多久，工作日和周末什么时候最快，以及出发前要准备什么。',
      h1: '骑摩托车\u200b去新山\u200b要多久？',
      hoursH: '什么时候过关最快', vsH: '骑摩托车走兀兰还是大士？', goH: '骑车去新山之前', qH: '骑士常问的问题',
      qs: [
        { q: '摩托车比汽车快吗？', a: '通常是。摩托车在关卡有专用车道，所以我们的估计给摩托车算的等候时间比汽车少。' },
        { q: '这些时间是在摩托车道量出来的吗？', a: '不是。我们根据道路车速、关卡摄像头和桥上的巴士推算，再按摩托车调整。请当作参考。' },
        { q: '出发前怎么查看？', a: '打开 crosslah!，选择“摩托车”。两个关卡、两个方向都有，还能看关卡摄像头。' },
      ],
    },
    walk: {
      title: '走路去新山要多久？步行过长堤的时间',
      desc: '现在走长堤步行去新山要多久：两边关卡的排队时间、走过长堤的时间、什么时候最快，以及步行安全须知。',
      h1: '走路去新山\u200b要多久？', about: { h: '怎么走', p: [] },
      hoursH: '什么时候走最快', goH: '走路去新山之前', qH: '步行者常问的问题',
      qs: [
        { q: '第二通道也可以走吗？', a: '不可以。只有长堤有人行道。' },
        { q: '走路比搭巴士快吗？', a: '有时候是。您不用等下一班巴士，也不会卡在桥上的巴士车龙里，但关卡排队是一样的。出发前请在应用里比较两者。' },
        { q: '排队时间是量出来的吗？', a: '不是，是估计，与巴士相同，因为步行者使用同一个大厅。走路的部分按一般速度计算。' },
      ],
    },
    bus: {
      title: '搭巴士去新山要多久？两个关卡的过关时间',
      desc: '现在搭巴士经兀兰或大士去新山、回新加坡要多久：两边关卡排队、等下一班巴士和过桥的估计时间。',
      h1: '搭巴士去新山\u200b要多久？',
      hoursH: '什么时候搭巴士最快', vsH: '搭巴士走兀兰还是大士？', goH: '搭巴士去新山之前', qH: '巴士乘客常问的问题',
      qs: [
        { q: '这个时间包括什么？', a: '从关卡到关卡：第一个关卡排队、在巴士车位等车、过桥和第二个关卡排队。去关卡和之后的路程不算在内。' },
        { q: '到了关卡要下车吗？', a: '要，两个关卡都要下车。请带上所有东西，办理出入境后再搭下一班巴士。车票或车资卡请留着。' },
        { q: '这些时间是量出来的吗？', a: '不是，是估计。我们根据巴士位置、营运商和 LTA 的资料，以及大家分享的排队时间推算。请当作参考。' },
        { q: '可以搭哪些巴士？', a: '应用列出每个车站的跨境巴士；营运商或 LTA 有提供时，还会显示实时到站时间。' },
      ],
    },
    'best-time': {
      title: '几点去新山最快？工作日和周末每个钟点的时间',
      desc: '去新山和回新加坡最快和最慢的钟点：工作日、周末和假日，每个钟点的通常过关时间，兀兰和大士都有。',
      h1: '几点去新山\u200b最快？',
      hoursH: '开车，每个钟点', goH: '过关之前', qH: '关于最佳时间的问题',
      qs: [
        { q: '星期五和假期最后一天不一样吗？', a: '不一样。放假前的傍晚去新山往往更塞，假期最后一晚回新加坡往往更塞。应用的“规划”页把这些日子分开显示。' },
        { q: '摩托车、巴士和步行的时段一样吗？', a: '繁忙的钟点大致相同，分钟数不同。每种过关方式都有自己的指南。' },
        { q: '通常时间怎么算出来？', a: '我们保存自己每小时的估计，取最近六个星期的中间值。这是估计，不是量出来的时间。' },
      ],
    },
  },
};

const ta: typeof en = {
  common: {
    langName: 'தமிழ்',
    open: 'நேரடி நேரங்களைப் பார்க்க', free: 'இலவசம், பதிவு தேவையில்லை', home: 'crosslah! முகப்பு',
    toJb: 'JB-க்கு', toSg: 'சிங்கப்பூருக்கு', min: 'நிமி', jb: 'ஜொகூர் பாரு', sg: 'சிங்கப்பூர்',
    hour: 'நேரம்', kind: { work: 'வேலை நாட்கள்', off: 'வார இறுதி, விடுமுறை' }, kindShort: { work: 'வேலை நாட்கள்', off: 'வார இறுதி' }, kindOne: { work: 'வேலை நாள்', off: 'வார இறுதி அல்லது விடுமுறை' },
    road: { causeway: 'காஸ்வே', second_link: 'இரண்டாவது இணைப்பு' },
    toJbFrom: { causeway: 'உட்லண்ட்ஸிலிருந்து JB', second_link: 'துவாஸிலிருந்து JB' }, toSgFrom: { causeway: 'JB-யிலிருந்து உட்லண்ட்ஸ்', second_link: 'JB-யிலிருந்து துவாஸ்' },
    way: { car: 'கார்', moto: 'மோட்டார் சைக்கிள்', bus: 'பேருந்து', walk: 'நடை' },
    asOf: (w, clock, day) => `${day}, ${clock} மணிக்கான ${w ? `${{ car: 'கார்', moto: 'மோட்டார் சைக்கிள்', bus: 'பேருந்து', walk: 'நடை' }[w]} ` : ''}நேர மதிப்பீடு. இந்தப் பக்கம் ஒவ்வொரு மணி நேரமும், செயலி ஒவ்வொரு நிமிடமும் புதுப்பிக்கப்படும்.`,
    openNow: 'இப்போதைய நேரத்திற்குச் செயலியைத் திறக்கவும்.',
    lead0: 'crosslah! இரண்டு சோதனைச் சாவடிகளிலும், இரு திசைகளிலும், ஒவ்வொரு நிமிடமும் நேரத்தை மதிப்பிடுகிறது.',
    tail: 'இரு திசைகளிலும் ஒவ்வொரு மணி நேரத்தையும் பார்க்கவும்.',
    hoursP: (w, r, n) => `${r ? `${r === 'causeway' ? 'காஸ்வே' : 'இரண்டாவது இணைப்பு'} வழியாக ` : ''}ஒவ்வொரு மணி நேரத்திலும் வழக்கமான ${{ car: 'கார்', moto: 'மோட்டார் சைக்கிள்', bus: 'பேருந்து', walk: 'நடை' }[w]} நேரம், நிமிடங்களில். விட்டுவிட்ட கோட்டைத் தொடும் பட்டைகள் ${n === 60 ? 'ஒரு மணி நேரம்' : `${n} நிமிடங்கள்`} அல்லது அதற்கு மேல் ஆகும்.`,
    limit: (n) => `${n} நிமி`,
    every: 'ஒவ்வொரு மணி நேரமும் நிமிடங்களில்', noDays: 'இதைக் காட்ட இன்னும் சில நாட்களின் தரவு தேவை.',
    records: (from, to, work, off) => `எங்கள் மணிநேர மதிப்பீடுகளின் நடு மதிப்பு, ${from} முதல் ${to} வரை: ${work} வேலை நாட்கள், ${off} வார இறுதி அல்லது விடுமுறை நாட்கள்.`,
    school: 'இது பள்ளி விடுமுறைக் காலம்; சாதாரண வாரங்கள் மாறுபடலாம்.',
    waysH: 'இப்போது கடக்கும் எல்லா வழிகளும்', vsP: 'காஸ்வே மிகவும் நெரிசலாக இருக்கும் மணி நேரத்தின் வழக்கமான நேரங்கள். ஒவ்வொரு சாவடிக்கும் செல்லும் பயணம் சேர்க்கப்படவில்லை.',
    backH: 'சிங்கப்பூருக்குத் திரும்பும்போது', goList: 'கடக்கும் முன் எடுத்துச் செல்ல வேண்டியவை, தெரிந்துகொள்ள வேண்டியவை',
    more: 'மேலும் வழிகாட்டிகள்', how: 'நாங்கள் மதிப்பிடும் முறை (ஆங்கிலம்)', seePlan: 'வரும் நாட்களைத் “திட்டம்” பக்கத்தில் பார்க்கவும்',
    link: DICTS.ta.guides,
  },
  pages: {
    causeway: {
      title: 'உட்லண்ட்ஸ் நெரிசல் இப்போது: காஸ்வே கடக்கும் நேரம்',
      desc: 'உட்லண்ட்ஸில் காஸ்வேயைக் கடக்க இப்போது எவ்வளவு நேரம்: JB-க்கும் சிங்கப்பூருக்கும், கார், மோட்டார் சைக்கிள், பேருந்து, நடை, மேலும் வேகமான நேரங்கள்.',
      h1: 'காஸ்வே நெரிசல் இப்போது எவ்வளவு?',
      about: { h: 'காஸ்வே பற்றி', p: ['காஸ்வே என்பது சிங்கப்பூரின் உட்லண்ட்ஸ் சோதனைச் சாவடிக்கும் ஜொகூர் பாரு நகர மையத்தில் உள்ள சாவடிக்கும் (BSI) இடையே கடலைக் கடக்கும் சுமார் 1 கி.மீ. நீளச் சாலை. இரவும் பகலும் திறந்திருக்கும். இரண்டு வழிகளில் இதில் மட்டுமே நடைபாதை உள்ளது.'] },
      hoursH: 'உட்லண்ட்ஸில் சிறந்த நேரங்கள்', goH: 'கடக்கும் முன்', qH: 'காஸ்வே பற்றிய கேள்விகள்',
      qs: [
        { q: 'காஸ்வேயா, இரண்டாவது இணைப்பா, எது வேகமானது?', a: 'அது ஒவ்வொரு மணி நேரமும் மாறும். JB-க்குச் செல்லும் நெரிசல் நேரங்களில் இரண்டாவது இணைப்பு பெரும்பாலும் வேகமானது; நெரிசல் இல்லாதபோது வழக்கமாக காஸ்வே. சாவடிக்குச் செல்லும் பயணம் சேர்க்கப்படவில்லை, அதை நீங்கள் கூட்டிக்கொள்ளுங்கள்.' },
        { q: 'நடந்து செல்லலாமா?', a: 'ஆம். பேருந்துப் பயணிகளைப் போல் பேருந்து மண்டபத்தில் குடிநுழைவை முடித்து, நடைபாதையில் செல்லுங்கள். நேரமும் பாதுகாப்புக் குறிப்புகளும் நடை வழிகாட்டியில் உள்ளன.' },
        { q: 'இந்த நேரத்தில் எவை அடங்கும்?', a: 'முதல் சோதனைச் சாவடிக்கு முன் உள்ள சாலையின் கடைசிப் பகுதி, இரண்டு சோதனைச் சாவடிகள், காஸ்வே. பேருந்துக்கும் நடைக்கும் சாவடி முதல் சாவடி வரை.' },
        { q: 'இந்த நேரங்கள் அளவிடப்பட்டவையா?', a: 'இல்லை, இவை மதிப்பீடுகள். LTA சாலை வேகம், சோதனைச் சாவடி கேமராக்கள், பாலத்தில் உள்ள பேருந்துகள் ஆகியவற்றிலிருந்து கணக்கிடப்படுகின்றன. வழிகாட்டியாக மட்டும் பயன்படுத்துங்கள்.' },
      ],
    },
    'second-link': {
      title: 'துவாஸ் இரண்டாவது இணைப்பு இப்போது: கடக்கும் நேரம்',
      desc: 'துவாஸில் இரண்டாவது இணைப்பைக் கடக்க இப்போது எவ்வளவு நேரம்: JB-க்கும் சிங்கப்பூருக்கும், கார், மோட்டார் சைக்கிள், பேருந்து, மேலும் எப்போது காஸ்வேயை விட வேகமானது.',
      h1: 'இரண்டாவது இணைப்பில் இப்போது எவ்வளவு நெரிசல்?',
      about: { h: 'இரண்டாவது இணைப்பு பற்றி', p: ['இரண்டாவது இணைப்பு என்பது சிங்கப்பூரின் மேற்கில் உள்ள துவாஸ் சோதனைச் சாவடிக்கும் ஜொகூரின் சுல்தான் அபு பக்கார் வளாகத்திற்கும் (KSAB) இடையே உள்ள சுமார் 2 கி.மீ. பாலம். இரவும் பகலும் திறந்திருக்கும். இதில் நடந்து செல்ல முடியாது.'] },
      hoursH: 'துவாஸில் சிறந்த நேரங்கள்', goH: 'கடக்கும் முன்', qH: 'இரண்டாவது இணைப்பு பற்றிய கேள்விகள்',
      qs: [
        { q: 'தூரம் அதிகமானாலும் இரண்டாவது இணைப்பு எப்போது பயனுள்ளது?', a: 'JB-க்குச் செல்லும் நெரிசல் நேரங்களில் இது பெரும்பாலும் காஸ்வேயை விட வேகமானது. ஆனால் சிங்கப்பூரின் கிழக்கிலிருந்தோ மையத்திலிருந்தோ வர அதிக நேரம் ஆகும்; அந்தப் பயணம் எங்கள் நேரத்தில் இல்லை. தேர்ந்தெடுக்கும் முன் அதைக் கூட்டிக்கொள்ளுங்கள்.' },
        { q: 'நடந்து செல்லலாமா?', a: 'முடியாது. காஸ்வேயில் மட்டுமே நடைபாதை உள்ளது. இங்கு கார், மோட்டார் சைக்கிள் அல்லது பேருந்து தேவை.' },
        { q: 'இந்த நேரத்தில் எவை அடங்கும்?', a: 'முதல் சோதனைச் சாவடிக்கு முன் உள்ள சாலையின் கடைசிப் பகுதி, இரண்டு சோதனைச் சாவடிகள், பாலம். பேருந்துக்குச் சாவடி முதல் சாவடி வரை.' },
        { q: 'இந்த நேரங்கள் அளவிடப்பட்டவையா?', a: 'இல்லை, இவை மதிப்பீடுகள். LTA சாலை வேகம், சோதனைச் சாவடி கேமராக்கள், பேருந்துகள் ஆகியவற்றிலிருந்து கணக்கிடப்படுகின்றன. வழிகாட்டியாக மட்டும் பயன்படுத்துங்கள்.' },
      ],
    },
    drive: {
      title: 'JB-க்கு காரில் எவ்வளவு நேரம்: உட்லண்ட்ஸ், துவாஸ்',
      desc: 'உட்லண்ட்ஸ், துவாஸ் வழியாக JB-க்குக் காரில் சென்று திரும்ப இப்போது எவ்வளவு நேரம், வேலை நாட்களிலும் வார இறுதியிலும் சிறந்த நேரங்கள், தயார் செய்ய வேண்டியவை.',
      h1: 'JB-க்கு காரில் செல்ல எவ்வளவு நேரம்?',
      hoursH: 'காரில் செல்ல சிறந்த நேரங்கள்', vsH: 'காரில் உட்லண்ட்ஸா, துவாஸா?', goH: 'JB-க்கு ஓட்டும் முன்', qH: 'ஓட்டுநர்கள் கேட்கும் கேள்விகள்',
      qs: [
        { q: 'இந்த நேரத்தில் எவை அடங்கும்?', a: 'முதல் சோதனைச் சாவடிக்கு முன் உள்ள சாலையின் கடைசிப் பகுதி, இரண்டு சோதனைச் சாவடிகள், பாலம். வீட்டிலிருந்து வரும் பயணமும் அதன் பிறகு நகருக்குள் செல்லும் பயணமும் சேர்க்கப்படவில்லை.' },
        { q: 'இந்த நேரங்கள் அளவிடப்பட்டவையா?', a: 'இல்லை, இவை மதிப்பீடுகள். LTA சாலை வேகம், சோதனைச் சாவடி கேமராக்கள், பாலத்தில் உள்ள பேருந்துகள் ஆகியவற்றிலிருந்து கணக்கிடப்படுகின்றன. வழிகாட்டியாக மட்டும் பயன்படுத்துங்கள்.' },
        { q: 'புறப்படும் முன் எப்படிப் பார்ப்பது?', a: 'crosslah!-ஐத் திறந்து கார் என்பதைத் தேர்ந்தெடுங்கள். இரண்டு வழிகளும் இரண்டு திசைகளும் சோதனைச் சாவடி கேமராக்களுடன் காட்டப்படும்.' },
      ],
    },
    motorbike: {
      title: 'JB-க்கு மோட்டார் சைக்கிளில்: உட்லண்ட்ஸ், துவாஸ் நேரம்',
      desc: 'உட்லண்ட்ஸ், துவாஸ் வழியாக JB-க்கு மோட்டார் சைக்கிளில் சென்று திரும்ப இப்போது எவ்வளவு நேரம், ஓட்டிச் செல்ல சிறந்த நேரங்கள், தயார் செய்ய வேண்டியவை.',
      h1: 'JB-க்கு மோட்டார் சைக்கிளில் எவ்வளவு நேரம்?',
      hoursH: 'ஓட்டிச் செல்ல சிறந்த நேரங்கள்', vsH: 'மோட்டார் சைக்கிளில் உட்லண்ட்ஸா, துவாஸா?', goH: 'JB-க்கு ஓட்டும் முன்', qH: 'ஓட்டுநர்கள் கேட்கும் கேள்விகள்',
      qs: [
        { q: 'மோட்டார் சைக்கிள் காரை விட வேகமானதா?', a: 'வழக்கமாக, ஆம். சோதனைச் சாவடிகளில் மோட்டார் சைக்கிள்களுக்குத் தனிப் பாதைகள் உள்ளன; எனவே எங்கள் மதிப்பீடு அவற்றுக்குக் குறைவான காத்திருப்பு நேரத்தைக் கணக்கிடுகிறது.' },
        { q: 'இந்த நேரங்கள் மோட்டார் சைக்கிள் பாதைகளில் அளவிடப்பட்டவையா?', a: 'இல்லை. சாலை வேகம், சோதனைச் சாவடி கேமராக்கள், பாலத்தில் உள்ள பேருந்துகள் ஆகியவற்றிலிருந்து கணக்கிட்டு, மோட்டார் சைக்கிள்களுக்காகச் சரிசெய்யப்படுகின்றன. வழிகாட்டியாக மட்டும் பயன்படுத்துங்கள்.' },
        { q: 'புறப்படும் முன் எப்படிப் பார்ப்பது?', a: 'crosslah!-ஐத் திறந்து மோட்டார் சைக்கிள் என்பதைத் தேர்ந்தெடுங்கள். இரண்டு வழிகளும் இரண்டு திசைகளும் சோதனைச் சாவடி கேமராக்களுடன் காட்டப்படும்.' },
      ],
    },
    walk: {
      title: 'JB-க்கு நடந்து செல்ல: காஸ்வே வழியாக எவ்வளவு நேரம்',
      desc: 'காஸ்வே வழியாக JB-க்கு நடந்து செல்ல இப்போது எவ்வளவு நேரம்: இரண்டு சாவடிகளின் வரிசைகள், சிறந்த நேரங்கள், பாதுகாப்பாக நடக்கும் வழிகள்.',
      h1: 'JB-க்கு நடந்து செல்ல எவ்வளவு நேரம்?', about: { h: 'எப்படி நடந்து செல்வது', p: [] },
      hoursH: 'நடக்க சிறந்த நேரங்கள்', goH: 'JB-க்கு நடக்கும் முன்', qH: 'நடப்பவர்கள் கேட்கும் கேள்விகள்',
      qs: [
        { q: 'இரண்டாவது இணைப்பிலும் நடக்கலாமா?', a: 'முடியாது. காஸ்வேயில் மட்டுமே நடைபாதை உள்ளது.' },
        { q: 'பேருந்தை விட நடப்பது வேகமானதா?', a: 'சில நேரங்களில். அடுத்த பேருந்துக்காகக் காத்திருக்க வேண்டாம், பாலத்தில் பேருந்து வரிசையிலும் சிக்க மாட்டீர்கள்; ஆனால் சாவடி வரிசைகள் ஒன்றே. தொடங்கும் முன் செயலியில் இரண்டையும் ஒப்பிடுங்கள்.' },
        { q: 'இந்த வரிசைகள் அளவிடப்பட்டவையா?', a: 'இல்லை, இவை பேருந்துகளுக்கான அதே மதிப்பீடுகள், ஏனெனில் நடப்பவர்களும் அதே மண்டபத்தைப் பயன்படுத்துகிறார்கள். நடை நேரம் சாதாரண வேகத்தில் கணக்கிடப்படுகிறது.' },
      ],
    },
    bus: {
      title: 'JB-க்கு பேருந்தில்: இரு சாவடிகளிலும் கடக்கும் நேரம்',
      desc: 'உட்லண்ட்ஸ், துவாஸ் வழியாக JB-க்குப் பேருந்தில் சென்று திரும்ப இப்போது எவ்வளவு நேரம்: இரண்டு சாவடி வரிசைகள், அடுத்த பேருந்துக்கான காத்திருப்பு, பயணம்.',
      h1: 'JB-க்கு பேருந்தில் எவ்வளவு நேரம்?',
      hoursH: 'பேருந்தில் செல்ல சிறந்த நேரங்கள்', vsH: 'பேருந்தில் உட்லண்ட்ஸா, துவாஸா?', goH: 'JB-க்குப் பேருந்தில் செல்லும் முன்', qH: 'பேருந்துப் பயணிகள் கேட்கும் கேள்விகள்',
      qs: [
        { q: 'இந்த நேரத்தில் எவை அடங்கும்?', a: 'சாவடி முதல் சாவடி வரை: முதல் வரிசை, பேருந்து நிறுத்துமிடத்தில் காத்திருப்பு, பாலத்தில் பயணம், இரண்டாவது வரிசை. சாவடிக்குச் செல்வதும் அதற்குப் பிந்தைய பயணமும் சேர்க்கப்படவில்லை.' },
        { q: 'சோதனைச் சாவடிகளில் இறங்க வேண்டுமா?', a: 'ஆம், இரண்டிலும். உங்கள் பொருட்கள் அனைத்தையும் எடுத்துக்கொண்டு, குடிநுழைவை முடித்து, அடுத்த பேருந்தில் ஏறுங்கள். பயணச்சீட்டையோ அட்டையையோ பத்திரமாக வைத்திருங்கள்.' },
        { q: 'இந்த நேரங்கள் அளவிடப்பட்டவையா?', a: 'இல்லை, இவை மதிப்பீடுகள். பேருந்துகளின் இருப்பிடம், இயக்குநர்கள் மற்றும் LTA தரவு, மக்கள் பகிரும் வரிசை நேரங்கள் ஆகியவற்றிலிருந்து கணக்கிடப்படுகின்றன. வழிகாட்டியாக மட்டும் பயன்படுத்துங்கள்.' },
        { q: 'எந்தப் பேருந்துகளில் செல்லலாம்?', a: 'ஒவ்வொரு நிறுத்தத்திலும் உள்ள எல்லை தாண்டும் பேருந்துகளைச் செயலி பட்டியலிடுகிறது; இயக்குநரோ LTA-வோ தரும்போது நேரடி வருகை நேரங்களும் உண்டு.' },
      ],
    },
    'best-time': {
      title: 'JB-க்குச் செல்ல சிறந்த நேரம்: ஒவ்வொரு மணி நேரமும்',
      desc: 'JB-க்குச் செல்லவும் சிங்கப்பூருக்குத் திரும்பவும் வேகமான, மெதுவான நேரங்கள்: வேலை நாட்கள், வார இறுதி, விடுமுறை, உட்லண்ட்ஸ் மற்றும் துவாஸ்.',
      h1: 'JB-க்குச் செல்ல சிறந்த நேரம் எது?',
      hoursH: 'காரில், ஒவ்வொரு மணி நேரமும்', goH: 'கடக்கும் முன்', qH: 'சிறந்த நேரம் பற்றிய கேள்விகள்',
      qs: [
        { q: 'வெள்ளிக்கிழமைகளும் விடுமுறையின் கடைசி நாளும் வேறுபடுமா?', a: 'ஆம். விடுமுறைக்கு முந்தைய மாலை JB-க்குப் பெரும்பாலும் அதிக நெரிசல்; விடுமுறையின் கடைசி இரவு சிங்கப்பூருக்குத் திரும்ப அதிக நெரிசல். செயலியின் திட்டப் பக்கம் இந்த நாட்களைத் தனியாகக் காட்டுகிறது.' },
        { q: 'மோட்டார் சைக்கிள், பேருந்து, நடைக்கும் இதே நேரங்களா?', a: 'நெரிசல் நேரங்கள் பெரும்பாலும் ஒன்றே, நிமிடங்கள் வேறு. ஒவ்வொரு வழிக்கும் தனி வழிகாட்டி உள்ளது.' },
        { q: 'வழக்கமான நேரங்கள் எப்படிக் கணக்கிடப்படுகின்றன?', a: 'ஒவ்வொரு மணி நேரத்திற்கும் எங்கள் மதிப்பீட்டைச் சேமித்து, கடந்த ஆறு வாரங்களின் நடு மதிப்பை எடுக்கிறோம். இவை மதிப்பீடுகள், அளவிடப்பட்ட நேரங்கள் அல்ல.' },
      ],
    },
  },
};

export const WORDS: Record<Lang, typeof en> = { en, ms, zh, ta };
