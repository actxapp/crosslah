// Terms of Use, in English and Bahasa Malaysia. Chinese readers see English.
import { OPERATOR, contact } from './operator';
import type { LegalDoc } from './privacy';

export const terms = (lang: 'en' | 'ms'): LegalDoc => (lang === 'ms' ? ms() : en());

const NAMES = 'the Immigration & Checkpoints Authority (ICA), the Land Transport Authority (LTA), the Immigration Department of Malaysia (JIM), the Royal Malaysian Customs Department (JKDM), Agensi Pengangkutan Awam Darat (APAD), Causeway Link, SBS Transit, SMRT, Transtar or any other bus operator, or any government agency';

const en = (): LegalDoc => ({
  title: 'Terms of Use',
  sections: [
    { h: 'About these terms', p: [
      'crosslah! is a free community project, made and looked after by one volunteer in their own time and at their own cost. It started from a simple wish: to help people who cross between Singapore and Johor Bahru plan their trip better, with the live and official information in one place.',
      'It is shared as a contribution to the community, not sold as a service. We do our best to keep it accurate and running, but we cannot promise that it always will be, and it comes without any warranty.',
      'Everyone who shares their location anonymously helps make the times more accurate for everyone else. Thank you for being part of it.',
      'These terms explain what crosslah! can and cannot do for you, and what we ask in return. By using crosslah! you agree to them. If you do not agree, please do not use it.',
    ] },
    { h: 'Independent project', p: [
      `crosslah! is an independent project. It is not affiliated with, endorsed by or operated by ${NAMES}. Names of routes, operators and places are used only to describe them and belong to their owners.`,
    ] },
    { h: 'How crosslah! is run and paid for', p: [
      'crosslah! is a volunteer project. It is free to use and is built and maintained in our own time, with hosting paid for by us.',
      'To cover running costs, crosslah! may show advertising (Google AdSense). Any income is used first for hosting and data costs, and the rest for developing crosslah! Advertisers do not pay for, and cannot influence, the times, estimates or notices crosslah! shows, and an ad is not an endorsement by us.',
      'Because crosslah! runs on a small budget, features may be limited, paused or changed when costs or traffic require it.',
    ] },
    { h: 'Estimates only', p: [
      'Waiting times, crossing times, forecasts and crowd levels are estimates. They combine anonymous reports from users, official open data and typical patterns, and can be wrong, late or missing. Hours marked "estimate" are based on a typical week, not on measurements.',
      'Always allow extra time when being late matters (work, flights, appointments), and follow the instructions of officers, signs and operators at the checkpoints. Do not rely on crosslah! for anything safety-critical.',
      'Driving times for cars and motorbikes are rough estimates: there is no live queue data for vehicles inside the checkpoints, so crosslah! reads the queue from signs around them (bus speeds, LTA reports and road speeds). Live traffic from TomTom covers the roads only. crosslah! also reads public traffic maps every 5 minutes to judge how slow each road is. Weather is from NEA measurements and forecasts and may differ at the checkpoint itself. The exchange rate is Bank Negara Malaysia\'s published reference rate, shown for guidance only; it is not an offer to exchange money and money changers and banks use their own rates.',
    ] },
    { h: 'Safe use', p: [
      'Do not use crosslah! while driving or riding. Ask a passenger, or check before you set off. Never stop in a lane or at a checkpoint to use your phone.',
    ] },
    { h: 'What you must not do', p: [
      'Submit false or automated reports, interfere with the service or its security, or use crosslah! in a way that breaks the law. We may block access that does.',
      'In feedback, do not include other people\'s personal details, or anything abusive, misleading or unlawful. You are responsible for what you write; we may delete any message.',
    ] },
    { h: 'No copying for other services', p: [
      'You may not scrape, crawl, bulk-download, mirror, frame or copy crosslah!\'s pages, data files, times, estimates, charts or text, whether by script, bot or by hand, to use in another app, website, channel, dataset or product, paid or free, without our written permission. This includes the files the app downloads to work (crosslah.app/data). Automated access is limited and may be refused or blocked without notice.',
      'Sharing a link to crosslah!, or a screenshot for your own personal, non-commercial use with credit to crosslah!, is fine.',
    ] },
    { h: 'Data and content', p: [
      'Data from third parties is used under their licences, listed on the Credits & licences page. Our own times, estimates and statistics are ours to publish in crosslah!; you may view them in the app and share them as allowed above. The app, its design and text are ours.',
    ] },
    { h: 'Links to other sites', p: [
      'crosslah! links to other websites and apps (for example official camera pages, Google Maps and Waze for directions, and official agency pages). We do not control them and are not responsible for their content or privacy practices.',
    ] },
    { h: 'Availability and changes', p: [
      'crosslah! is provided free of charge, "as is" and "as available". We may change, pause or stop any part of it at any time. We may update these terms; the date below shows the latest version, and continued use means you accept it.',
    ] },
    { h: 'Liability', p: [
      'To the extent permitted by law, we are not liable for any loss or damage arising from using or not being able to use crosslah!, including missed transport, delays, or decisions made on its estimates. Nothing in these terms limits liability that cannot be limited by law, including rights you have as a consumer.',
    ] },
    { h: 'Governing law', p: [
      'These terms are governed by the laws of Malaysia. Disputes go to the courts of Malaysia, without affecting any right you have to bring proceedings where you live.',
    ] },
    { h: 'Contact', p: [
      `${contact()}. Last updated ${OPERATOR.updated}. If the English and Bahasa Malaysia versions differ, the English version applies.`,
    ] },
  ],
});

const ms = (): LegalDoc => ({
  title: 'Terma Penggunaan',
  sections: [
    { h: 'Mengenai terma ini', p: [
      'crosslah! ialah projek komuniti percuma, dibina dan dijaga oleh seorang sukarelawan pada masa lapang dan dengan belanja sendiri. Ia bermula daripada hasrat yang mudah: membantu orang yang berulang-alik antara Singapura dan Johor Bahru merancang perjalanan dengan lebih baik, dengan maklumat langsung dan rasmi di satu tempat.',
      'Ia dikongsi sebagai sumbangan kepada komuniti, bukan dijual sebagai perkhidmatan. Kami berusaha sedaya upaya untuk memastikan ia tepat dan sentiasa berfungsi, tetapi kami tidak dapat menjamin ia sentiasa begitu, dan ia disediakan tanpa sebarang waranti.',
      'Setiap orang yang berkongsi lokasi secara tanpa nama membantu menjadikan masa lebih tepat untuk semua. Terima kasih kerana menyertainya.',
      'Terma ini menerangkan apa yang crosslah! boleh dan tidak boleh lakukan untuk anda, dan apa yang kami minta sebagai balasan. Dengan menggunakan crosslah! anda bersetuju dengan terma ini. Jika anda tidak bersetuju, sila jangan menggunakannya.',
    ] },
    { h: 'Projek bebas', p: [
      'crosslah! ialah projek bebas. Ia tidak bergabung dengan, disokong oleh atau dikendalikan oleh Penguasa Imigresen & Pusat Pemeriksaan (ICA), Penguasa Pengangkutan Darat (LTA), Jabatan Imigresen Malaysia (JIM), Jabatan Kastam Diraja Malaysia (JKDM), Agensi Pengangkutan Awam Darat (APAD), Causeway Link, SBS Transit, SMRT, Transtar atau mana-mana pengendali bas lain, atau mana-mana agensi kerajaan. Nama laluan, pengendali dan tempat digunakan hanya untuk menerangkannya dan adalah milik pemiliknya.',
    ] },
    { h: 'Cara crosslah! dikendalikan dan dibiayai', p: [
      'crosslah! ialah projek sukarela. Ia percuma untuk digunakan, dibina dan diselenggara pada masa lapang kami, dan kos hos dibayar oleh kami.',
      'Untuk menampung kos operasi, crosslah! mungkin memaparkan iklan (Google AdSense). Sebarang pendapatan digunakan dahulu untuk kos hos dan data, dan bakinya untuk membangunkan crosslah! Pengiklan tidak membayar untuk, dan tidak boleh mempengaruhi, masa, anggaran atau notis yang dipaparkan crosslah!, dan iklan bukan sokongan daripada kami.',
      'Oleh kerana crosslah! beroperasi dengan bajet kecil, ciri-ciri mungkin dihadkan, dihentikan sementara atau diubah apabila kos atau trafik memerlukannya.',
    ] },
    { h: 'Anggaran sahaja', p: [
      'Masa menunggu, masa melintas, ramalan dan tahap kesesakan ialah anggaran. Ia menggabungkan laporan tanpa nama daripada pengguna, data terbuka rasmi dan corak biasa, dan boleh salah, lewat atau tiada. Jam yang ditanda "anggaran" berdasarkan minggu biasa, bukan pengukuran.',
      'Sentiasa peruntukkan masa tambahan apabila kelewatan penting (kerja, penerbangan, temu janji), dan ikut arahan pegawai, papan tanda dan pengendali di pusat pemeriksaan. Jangan bergantung pada crosslah! untuk apa-apa yang kritikal kepada keselamatan.',
      'Masa memandu untuk kereta dan motosikal ialah anggaran kasar: tiada data barisan langsung untuk kenderaan di dalam pusat pemeriksaan, jadi crosslah! membaca barisan daripada tanda di sekelilingnya (kelajuan bas, laporan LTA dan kelajuan jalan). Trafik langsung daripada TomTom hanya meliputi jalan. crosslah! juga membaca peta trafik awam setiap 5 minit untuk menilai sejauh mana perlahannya setiap jalan. Cuaca adalah daripada ukuran dan ramalan NEA dan mungkin berbeza di pusat pemeriksaan itu sendiri. Kadar pertukaran ialah kadar rujukan yang diterbitkan oleh Bank Negara Malaysia, dipaparkan sebagai panduan sahaja; ia bukan tawaran untuk menukar wang dan pengurup wang serta bank menggunakan kadar sendiri.',
    ] },
    { h: 'Penggunaan selamat', p: [
      'Jangan gunakan crosslah! semasa memandu atau menunggang. Minta penumpang, atau semak sebelum bertolak. Jangan sekali-kali berhenti di lorong atau di pusat pemeriksaan untuk menggunakan telefon anda.',
    ] },
    { h: 'Perkara yang tidak boleh dilakukan', p: [
      'Menghantar laporan palsu atau automatik, mengganggu perkhidmatan atau keselamatannya, atau menggunakan crosslah! dengan cara yang melanggar undang-undang. Kami boleh menyekat akses sedemikian.',
      'Dalam maklum balas, jangan masukkan butiran peribadi orang lain, atau apa-apa yang kesat, mengelirukan atau menyalahi undang-undang. Anda bertanggungjawab atas apa yang anda tulis; kami boleh memadam mana-mana mesej.',
    ] },
    { h: 'Dilarang menyalin untuk perkhidmatan lain', p: [
      'Anda tidak boleh mengikis, merangkak, memuat turun secara pukal, mencerminkan, membingkai atau menyalin halaman, fail data, masa, anggaran, carta atau teks crosslah!, sama ada dengan skrip, bot atau secara manual, untuk digunakan dalam aplikasi, laman web, saluran, set data atau produk lain, berbayar atau percuma, tanpa kebenaran bertulis kami. Ini termasuk fail yang dimuat turun oleh aplikasi untuk berfungsi (crosslah.app/data). Akses automatik dihadkan dan boleh ditolak atau disekat tanpa notis.',
      'Berkongsi pautan ke crosslah!, atau tangkapan skrin untuk kegunaan peribadi bukan komersial anda dengan penghargaan kepada crosslah!, adalah dibenarkan.',
    ] },
    { h: 'Data dan kandungan', p: [
      'Data daripada pihak ketiga digunakan di bawah lesen mereka, yang disenaraikan di halaman Penghargaan & lesen. Masa, anggaran dan statistik kami sendiri adalah milik kami untuk diterbitkan dalam crosslah!; anda boleh melihatnya dalam aplikasi dan berkongsinya seperti yang dibenarkan di atas. Aplikasi, reka bentuk dan teksnya adalah milik kami.',
    ] },
    { h: 'Pautan ke laman lain', p: [
      'crosslah! memaut ke laman web dan aplikasi lain (contohnya halaman kamera rasmi, Google Maps dan Waze untuk arah, dan halaman agensi rasmi). Kami tidak mengawalnya dan tidak bertanggungjawab ke atas kandungan atau amalan privasinya.',
    ] },
    { h: 'Ketersediaan dan perubahan', p: [
      'crosslah! disediakan secara percuma, "seadanya" dan "mengikut ketersediaan". Kami boleh mengubah, menjeda atau menghentikan mana-mana bahagiannya pada bila-bila masa. Kami boleh mengemas kini terma ini; tarikh di bawah menunjukkan versi terkini, dan penggunaan berterusan bermakna anda menerimanya.',
    ] },
    { h: 'Liabiliti', p: [
      'Setakat yang dibenarkan oleh undang-undang, kami tidak bertanggungjawab atas sebarang kerugian atau kerosakan akibat menggunakan atau tidak dapat menggunakan crosslah!, termasuk terlepas pengangkutan, kelewatan, atau keputusan yang dibuat berdasarkan anggarannya. Tiada apa-apa dalam terma ini mengehadkan liabiliti yang tidak boleh dihadkan oleh undang-undang, termasuk hak anda sebagai pengguna.',
    ] },
    { h: 'Undang-undang yang mentadbir', p: [
      'Terma ini ditadbir oleh undang-undang Malaysia. Pertikaian dibawa ke mahkamah Malaysia, tanpa menjejaskan hak anda untuk membawa prosiding di tempat anda tinggal.',
    ] },
    { h: 'Hubungi', p: [
      `${contact()}. Kemas kini terakhir ${OPERATOR.updated}. Jika versi bahasa Inggeris dan Bahasa Malaysia berbeza, versi bahasa Inggeris terpakai.`,
    ] },
  ],
});
