// Privacy Notice, in English and Bahasa Malaysia (Malaysia PDPA s.7(3) requires both). Chinese readers see English.
// Written to match exactly what the app does; if the data flow changes, change this text in the same commit.
import { OPERATOR, contact } from './operator';

export interface LegalDoc { title: string; sections: { h: string; p: string[] }[] }

export const privacy = (lang: 'en' | 'ms'): LegalDoc => (lang === 'ms' ? ms() : en());

const en = (): LegalDoc => ({
  title: 'Privacy Notice',
  sections: [
    { h: 'Who we are', p: [
      `crosslah! is a volunteer community project, built and run by its developer in their own time. We decide how the data described here is used (the "data controller" under Malaysia's Personal Data Protection Act 2010, and the "organisation" under Singapore's Personal Data Protection Act 2012).`,
      `Data protection officer and contact for every request in this notice: ${contact()}.`,
    ] },
    { h: 'In short', p: [
      'You can use crosslah! without an account and without sharing anything. We never ask for your name, phone number, email, IC or passport number.',
      'If you choose to share your location, your GPS position stays on your phone. We only receive which checkpoint or bus stop area you were in, when you entered and left, and a random anonymous ID that changes every 24 hours.',
    ] },
    { h: 'What we collect', p: [
      'When you only browse: nothing that identifies you is stored by us. Your settings (language, theme, look, tab style and order of your tiles, favourites, direction), the place you go to in JB and your home station if you pick them, the last time you tapped that you are through the checkpoint (which way and when), and a copy of the latest data are kept in your own browser storage and are not sent to us. Our hosting providers receive your IP address and browser details to deliver the page, as every website does, and our server counts requests from each IP address for one minute at a time to slow down heavy automated downloading; we do not store them in our database.',
      'Usage counts: each time the app opens it tells us it was opened. Once a day it also sends your language, theme, look, phone type (iPhone, Android or computer), whether crosslah! is on your home screen, how you arrived (for example a link shared on WhatsApp) and whether location sharing is on. Turning location sharing on or off, or your phone blocking it, is counted the same way. We only add these to daily totals: there is no ID and your IP address is not stored, so we cannot tell who you are or link one day to the next.',
      'Visit counts: Cloudflare Web Analytics counts visits and measures how fast pages load. A small Cloudflare script in the page tells Cloudflare which page was opened, the site you came from and the loading times; Cloudflare also sees your IP address and browser details, as it does for every page it delivers. It uses no cookies and stores nothing on your phone. We see only totals, for example by country, type of device or browser, never who you are.',
      'Feedback (optional): if you send feedback we store the topic, your message, your language and, if you tick the box, the screen you were on and the app version. A face rating is only added to a running total of ratings and is never stored with your message. Please do not write your name, IC or passport number, phone number, email, car plate or anything else that identifies you or someone else: the message is stored as you wrote it. To have a message removed, write to us with roughly when you sent it and what it said.',
      'When you turn on location sharing, your phone checks, on the phone, whether you are inside one of our checkpoint or bus stop areas. For each visit to such an area it sends: the area, the time you entered and left, a rough accuracy band (for example "within 30 m"), whether you left walking or in a vehicle, a random visit ID, and a random anonymous ID that changes every 24 hours. Your coordinates, IP address and device identifiers are never part of what is stored.',
      'While you share, the Map shows a pin where you are. It is drawn on your phone from the position your phone already checks, only you can see it, and it is not saved or sent. It goes when you stop sharing. The Map moves to it only when you tap the button for it; the map pictures of that area then come from our map provider, as for any place you look at.',
      'While you share, your phone also keeps your own crossings (the checkpoint areas, the times and how long each part took) for 48 hours so it can show them to you, and a count of how many crossings you have shared. They stay on your phone and are never sent. "Get a new anonymous ID" deletes the crossings; the count, which holds no place or time, stays. Sharing a crossing as an image, including one still under way (where crosslah! last saw you and when), is your choice, through your phone\'s share sheet; the picture is made on your phone.',
      'Direction: if you have already allowed crosslah! to use your location, it checks on your phone which side of the border you are on, to show the right direction: once when it opens or comes back to the screen after a while, and with each position while you share. The position is not sent or kept. You can turn this off in Settings > Pick my direction from where I am.',
      'Bot check: when you start sharing (and about once a day while you keep sharing), send feedback, or look at car or motorbike times (which asks for live traffic), Cloudflare Turnstile checks that a person, not a script, is doing it. Cloudflare processes browser and device signals for this under its own privacy policy (https://www.cloudflare.com/privacypolicy/). We only receive pass or fail. So that one phone counts as one person, each check is good for one anonymous ID: we keep a scrambled code made from that ID, which we cannot turn back into the ID, and delete it after about a day.',
      'Live traffic for driving trips: our server asks TomTom for the traffic between two fixed points at each crossing (Causeway and Second Link) in the direction you are looking at. Your location, IP address and device details are not sent to TomTom, and the result is shown to you and not stored. To stop overuse, Cloudflare counts requests per IP address for one minute; we do not store the address.',
      'Directions links: the Google Maps and Waze buttons open those apps or sites with the checkpoint as the destination, or JB Sentral for "Show the way" after you have crossed. What happens there is covered by Google\'s and Waze\'s own privacy policies; crosslah! receives nothing back.',
    ] },
    { h: 'ICA posts from Facebook (optional)', p: [
      'Home has a button to show ICA\'s posts from its official Facebook page. Until you tap it, nothing is loaded from Facebook. When you tap it, your browser loads Meta\'s Page Plugin directly from Facebook: Meta Platforms receives your IP address and browser details, and may set or read its own cookies, under its own privacy policy (https://www.facebook.com/privacy/policy). crosslah! receives nothing from this.',
      'This choice is not remembered: on your next visit nothing loads from Facebook until you tap again. Tap "Hide" to remove the posts.',
    ] },
    { h: 'Advertising (Google AdSense)', p: [
      'crosslah! does not show ads yet. To pay for hosting it may show ads from Google AdSense, and this section says how they will work. We will not switch ads on without updating this notice and the date at the top.',
      'Ads load only after you choose in a short prompt: personalised ads (Google may use cookies or similar identifiers to choose ads based on your activity on other sites) or non-personalised ads (chosen from the page and your rough location from your IP address; Google still uses cookies to limit how often you see an ad and to detect fraud). Until you choose, no ad code is loaded. You can change your choice in Settings.',
      'Google Ireland Ltd / Google LLC acts under its own privacy policy. See how Google uses information from sites that use its services (https://policies.google.com/technologies/partner-sites) and manage ad personalisation at https://adssettings.google.com.',
      'Ads are never shown in the location-sharing screens, and location-sharing data is never passed to Google or any advertiser.',
    ] },
    { h: 'Why we use it', p: [
      'Only to estimate queue and waiting times at the checkpoints and bus stops, and to publish statistics about them. Published figures are totals for an area and hour, shown only when at least 5 people contributed. The Now screen also shows how many people opened crosslah! today and how many phones shared a checkpoint wait today ("a few" when it is fewer than 5).',
      'Usage totals, visit counts and feedback are used only to see how crosslah! is used and to improve it.',
      'We do not use the data for advertising, profiling, or to identify anyone, and we do not sell it. Location-sharing data is never given to advertisers or used to choose ads.',
    ] },
    { h: 'Your consent and choices', p: [
      'Location sharing is off until you turn it on. You can pause it at any time in Settings, and it stops by itself when you close or hide the page.',
      'Settings > Location sharing > "Get a new anonymous ID" retires your current ID: we delete every visit stored under it straight away and never accept that ID again. You can do this as often as you like.',
      'Withdrawing consent does not affect totals already published, because they contain no ID.',
    ] },
    { h: 'How long we keep it', p: [
      'Individual visits to a checkpoint or bus stop area: 48 hours, then deleted automatically. Retired anonymous IDs: 7 days (only so they cannot be reused), then deleted. Hourly totals per area, which contain no ID: up to 2 years. The scrambled code kept with a bot check: about a day.',
      'Feedback messages: 2 months, then deleted automatically. Daily usage totals: up to 2 years. Rating totals: for as long as crosslah! runs. Neither total contains an ID. Visit counts: kept by Cloudflare, where we can look back six months.',
    ] },
    { h: 'Who processes it, and where', p: [
      'Supabase Inc. (database) stores the data in its Singapore region. Cloudflare Inc. (hosting, bot check, visit counts) serves the app from its global network, so requests may pass through servers outside Malaysia and Singapore. Both act on our instructions under their data processing terms. GitHub Inc. hosts our source code and receives no user data.',
      'We transfer data outside Malaysia only to places with data protection laws substantially similar to the PDPA or under contractual safeguards, as Malaysia\'s PDPA s.129 and Singapore\'s Transfer Limitation Obligation require.',
      'We disclose data to authorities only when the law requires it. Because we hold no names or contact details, we cannot link a visit to a person.',
    ] },
    { h: 'Security and breaches', p: [
      'The database cannot be read from the app at all; the app can only send visits, usage counts and feedback through our server, which checks each one. Access is encrypted in transit. If a data breach happens that is likely to cause significant harm, we will notify Malaysia\'s Personal Data Protection Commissioner within 72 hours and Singapore\'s PDPC within 3 calendar days, and tell affected users where we can reach them.',
    ] },
    { h: 'Your rights', p: [
      `You may ask to access or correct your personal data, or withdraw consent, by writing to ${contact()}. We reply within 21 days. As we do not know who you are, we may only be able to act on data linked to the anonymous ID on your phone; "Get a new anonymous ID" deletes it immediately without needing to contact us.`,
      `We aim to meet Malaysia's Personal Data Protection Act 2010 and Singapore's Personal Data Protection Act 2012. If you have a question or concern about how your data is handled, please write to us at ${contact()} and we will look into it and reply within 21 days. This does not affect any right you have under these laws.`,
    ] },
    { h: 'Children', p: [
      'If you are under 18, please ask a parent or guardian before turning on location sharing.',
    ] },
    { h: 'Changes and language', p: [
      `Last updated ${OPERATOR.privacyUpdated}. We will show a notice in the app before any change that affects location sharing. This notice is available in English and Bahasa Malaysia; if they differ, the English version applies to the extent the law allows.`,
    ] },
  ],
});

const ms = (): LegalDoc => ({
  title: 'Notis Privasi',
  sections: [
    { h: 'Siapa kami', p: [
      `crosslah! ialah projek komuniti sukarela, dibina dan dikendalikan oleh pembangunnya pada masa lapang. Kami menentukan cara data yang diterangkan di sini digunakan ("pengawal data" di bawah Akta Perlindungan Data Peribadi 2010 Malaysia, dan "organisasi" di bawah Akta Perlindungan Data Peribadi 2012 Singapura).`,
      `Pegawai perlindungan data dan hubungan untuk setiap permintaan dalam notis ini: ${contact()}.`,
    ] },
    { h: 'Ringkasnya', p: [
      'Anda boleh menggunakan crosslah! tanpa akaun dan tanpa berkongsi apa-apa. Kami tidak pernah meminta nama, nombor telefon, e-mel, nombor kad pengenalan atau pasport anda.',
      'Jika anda memilih untuk berkongsi lokasi, kedudukan GPS anda kekal di telefon anda. Kami hanya menerima kawasan pusat pemeriksaan atau hentian bas yang anda berada, masa anda masuk dan keluar, dan ID tanpa nama rawak yang bertukar setiap 24 jam.',
    ] },
    { h: 'Apa yang kami kumpul', p: [
      'Apabila anda hanya melayari: tiada apa-apa yang mengenal pasti anda disimpan oleh kami. Tetapan anda (bahasa, tema, rupa, gaya tab dan susunan jubin anda, kegemaran, arah), tempat yang anda tuju di JB dan stesen rumah anda jika anda memilihnya, kali terakhir anda mengetik bahawa anda sudah melepasi pemeriksaan (arah dan masanya), dan salinan data terkini disimpan dalam storan pelayar anda sendiri dan tidak dihantar kepada kami. Penyedia hos kami menerima alamat IP dan butiran pelayar anda untuk menghantar halaman, seperti setiap laman web, dan pelayan kami mengira permintaan daripada setiap alamat IP selama satu minit pada satu masa untuk memperlahankan muat turun automatik yang berat; kami tidak menyimpannya dalam pangkalan data kami.',
      'Kiraan penggunaan: setiap kali aplikasi dibuka, ia memberitahu kami bahawa ia dibuka. Sekali sehari ia juga menghantar bahasa, tema, rupa, jenis telefon anda (iPhone, Android atau komputer), sama ada crosslah! ada di skrin utama anda, cara anda tiba (contohnya pautan yang dikongsi di WhatsApp) dan sama ada perkongsian lokasi dihidupkan. Menghidupkan atau mematikan perkongsian lokasi, atau telefon anda menyekatnya, dikira dengan cara yang sama. Kami hanya menambahnya kepada jumlah harian: tiada ID dan alamat IP anda tidak disimpan, jadi kami tidak dapat mengetahui siapa anda atau mengaitkan satu hari dengan hari lain.',
      'Kiraan lawatan: Cloudflare Web Analytics mengira lawatan dan mengukur kepantasan halaman dimuatkan. Skrip kecil Cloudflare dalam halaman memberitahu Cloudflare halaman yang dibuka, laman web yang membawa anda ke sini dan masa pemuatan; Cloudflare juga melihat alamat IP dan butiran pelayar anda, seperti untuk setiap halaman yang dihantarnya. Ia tidak menggunakan kuki dan tidak menyimpan apa-apa dalam telefon anda. Kami hanya melihat jumlah, contohnya mengikut negara, jenis peranti atau pelayar, dan tidak pernah mengetahui siapa anda.',
      'Maklum balas (pilihan): jika anda menghantar maklum balas, kami menyimpan topik, mesej anda, bahasa anda dan, jika anda menanda kotak itu, skrin yang anda gunakan dan versi aplikasi. Penilaian wajah hanya ditambah kepada jumlah keseluruhan penilaian dan tidak pernah disimpan bersama mesej anda. Sila jangan tulis nama, nombor kad pengenalan atau pasport, nombor telefon, e-mel, nombor plat kenderaan atau apa-apa yang boleh mengenal pasti anda atau orang lain: mesej disimpan seperti yang anda tulis. Untuk memadam sesuatu mesej, tulis kepada kami dengan anggaran bila anda menghantarnya dan apa kandungannya.',
      'Apabila anda menghidupkan perkongsian lokasi, telefon anda menyemak, di dalam telefon, sama ada anda berada di dalam salah satu kawasan pusat pemeriksaan atau hentian bas kami. Bagi setiap lawatan ke kawasan sedemikian ia menghantar: kawasan, masa anda masuk dan keluar, julat ketepatan anggaran (contohnya "dalam 30 m"), sama ada anda keluar berjalan kaki atau dengan kenderaan, ID lawatan rawak, dan ID tanpa nama rawak yang bertukar setiap 24 jam. Koordinat, alamat IP dan pengecam peranti anda tidak pernah disimpan.',
      'Semasa anda berkongsi, Peta menunjukkan pin di tempat anda berada. Ia dilukis pada telefon anda daripada kedudukan yang memang sudah disemak oleh telefon anda, hanya anda yang boleh melihatnya, dan ia tidak disimpan atau dihantar. Pin itu hilang apabila anda berhenti berkongsi. Peta bergerak ke situ hanya apabila anda mengetik butangnya; gambar peta kawasan itu kemudian datang daripada penyedia peta kami, seperti mana-mana tempat yang anda lihat.',
      'Semasa anda berkongsi, telefon anda juga menyimpan lintasan anda sendiri (kawasan pusat pemeriksaan, masa dan tempoh setiap bahagian) selama 48 jam supaya ia boleh memaparkannya kepada anda, serta kiraan berapa banyak lintasan yang telah anda kongsi. Ia kekal dalam telefon anda dan tidak pernah dihantar. "Dapatkan ID tanpa nama baharu" memadam lintasan tersebut; kiraan, yang tidak mengandungi tempat atau masa, kekal. Berkongsi lintasan sebagai imej, termasuk yang masih berlangsung (tempat crosslah! terakhir melihat anda dan bila), ialah pilihan anda, melalui menu kongsi telefon anda; gambar itu dibuat dalam telefon anda.',
      'Arah: jika anda sudah membenarkan crosslah! menggunakan lokasi anda, ia menyemak di dalam telefon anda di sebelah sempadan mana anda berada, untuk memaparkan arah yang betul: sekali apabila dibuka atau kembali ke skrin selepas beberapa ketika, dan dengan setiap kedudukan semasa anda berkongsi. Kedudukan itu tidak dihantar atau disimpan. Anda boleh mematikannya dalam Tetapan > Pilih arah berdasarkan lokasi saya.',
      'Semakan bot: apabila anda mula berkongsi (dan kira-kira sekali sehari selagi anda terus berkongsi), menghantar maklum balas, atau melihat masa kereta atau motosikal (yang meminta trafik langsung), Cloudflare Turnstile menyemak bahawa yang melakukannya ialah manusia, bukan skrip. Cloudflare memproses isyarat pelayar dan peranti untuk tujuan ini di bawah dasar privasinya sendiri (https://www.cloudflare.com/privacypolicy/). Kami hanya menerima lulus atau gagal. Supaya satu telefon dikira sebagai seorang, setiap semakan sah untuk satu ID tanpa nama sahaja: kami menyimpan kod yang dikaburkan daripada ID itu, yang tidak dapat kami tukar semula kepada ID tersebut, dan memadamnya selepas kira-kira sehari.',
      'Trafik langsung untuk perjalanan memandu: pelayan kami meminta TomTom trafik antara dua titik tetap di setiap laluan (Tambak dan Laluan Kedua) bagi arah yang anda lihat. Lokasi, alamat IP dan butiran peranti anda tidak dihantar kepada TomTom, dan hasilnya dipaparkan kepada anda dan tidak disimpan. Untuk mengelakkan penggunaan berlebihan, Cloudflare mengira permintaan bagi setiap alamat IP selama satu minit; kami tidak menyimpan alamat itu.',
      'Pautan arah: butang Google Maps dan Waze membuka aplikasi atau laman tersebut dengan pusat pemeriksaan sebagai destinasi, atau JB Sentral bagi "Tunjuk jalan" selepas anda melintas. Apa yang berlaku di sana tertakluk kepada dasar privasi Google dan Waze sendiri; crosslah! tidak menerima apa-apa kembali.',
    ] },
    { h: 'Siaran ICA dari Facebook (pilihan)', p: [
      'Laman Utama ada butang untuk menunjukkan siaran ICA dari halaman Facebook rasminya. Selagi anda tidak mengetiknya, tiada apa-apa dimuatkan dari Facebook. Apabila anda mengetiknya, pelayar anda memuatkan Page Plugin Meta terus dari Facebook: Meta Platforms menerima alamat IP dan butiran pelayar anda, dan mungkin menetapkan atau membaca kukinya sendiri, di bawah dasar privasinya sendiri (https://www.facebook.com/privacy/policy). crosslah! tidak menerima apa-apa daripada ini.',
      'Pilihan ini tidak diingati: pada lawatan seterusnya tiada apa-apa dimuatkan dari Facebook sehingga anda mengetik semula. Ketik "Sembunyi" untuk membuang siaran.',
    ] },
    { h: 'Pengiklanan (Google AdSense)', p: [
      'crosslah! belum memaparkan iklan. Untuk membayar kos hos, ia mungkin memaparkan iklan daripada Google AdSense, dan bahagian ini menerangkan cara ia akan berfungsi. Kami tidak akan menghidupkan iklan tanpa mengemas kini notis ini dan tarikh di atasnya.',
      'Iklan dimuatkan hanya selepas anda memilih dalam gesaan ringkas: iklan diperibadikan (Google mungkin menggunakan kuki atau pengecam serupa untuk memilih iklan berdasarkan aktiviti anda di laman lain) atau iklan tidak diperibadikan (dipilih berdasarkan halaman dan lokasi kasar anda daripada alamat IP; Google masih menggunakan kuki untuk mengehadkan kekerapan iklan dan mengesan penipuan). Selagi anda belum memilih, tiada kod iklan dimuatkan. Anda boleh menukar pilihan dalam Tetapan.',
      'Google Ireland Ltd / Google LLC bertindak di bawah dasar privasinya sendiri. Lihat cara Google menggunakan maklumat daripada laman yang menggunakan perkhidmatannya (https://policies.google.com/technologies/partner-sites) dan urus pemperibadian iklan di https://adssettings.google.com.',
      'Iklan tidak pernah dipaparkan dalam skrin perkongsian lokasi, dan data perkongsian lokasi tidak pernah dihantar kepada Google atau mana-mana pengiklan.',
    ] },
    { h: 'Mengapa kami menggunakannya', p: [
      'Hanya untuk menganggar masa beratur dan menunggu di pusat pemeriksaan dan hentian bas, dan untuk menerbitkan statistik mengenainya. Angka yang diterbitkan ialah jumlah bagi sesuatu kawasan dan jam, dan hanya ditunjukkan apabila sekurang-kurangnya 5 orang menyumbang. Skrin Sekarang juga menunjukkan berapa ramai orang membuka crosslah! hari ini dan berapa banyak telefon berkongsi masa menunggu di pusat pemeriksaan hari ini ("beberapa" jika kurang daripada 5).',
      'Jumlah penggunaan, kiraan lawatan dan maklum balas hanya digunakan untuk melihat cara crosslah! digunakan dan untuk menambah baiknya.',
      'Kami tidak menggunakan data untuk pengiklanan, pemprofilan atau untuk mengenal pasti sesiapa, dan kami tidak menjualnya. Data perkongsian lokasi tidak pernah diberikan kepada pengiklan atau digunakan untuk memilih iklan.',
    ] },
    { h: 'Persetujuan dan pilihan anda', p: [
      'Perkongsian lokasi dimatikan sehingga anda menghidupkannya. Anda boleh menjedanya bila-bila masa dalam Tetapan, dan ia berhenti sendiri apabila anda menutup atau menyembunyikan halaman.',
      'Tetapan > Perkongsian lokasi > "Dapatkan ID tanpa nama baharu" menamatkan ID semasa anda: kami memadam setiap lawatan yang disimpan di bawahnya serta-merta dan tidak akan menerima ID itu lagi. Anda boleh melakukannya seberapa kerap yang anda mahu.',
      'Menarik balik persetujuan tidak menjejaskan jumlah yang telah diterbitkan, kerana ia tidak mengandungi sebarang ID.',
    ] },
    { h: 'Berapa lama kami menyimpannya', p: [
      'Lawatan individu ke kawasan pusat pemeriksaan atau hentian bas: 48 jam, kemudian dipadam secara automatik. ID tanpa nama yang ditamatkan: 7 hari (hanya supaya ia tidak boleh digunakan semula), kemudian dipadam. Jumlah setiap jam bagi setiap kawasan, yang tidak mengandungi ID: sehingga 2 tahun. Kod yang disimpan dengan semakan bot: kira-kira sehari.',
      'Mesej maklum balas: 2 bulan, kemudian dipadam secara automatik. Jumlah penggunaan harian: sehingga 2 tahun. Jumlah penilaian: selagi crosslah! beroperasi. Kedua-dua jumlah tidak mengandungi ID. Kiraan lawatan: disimpan oleh Cloudflare, dan kami boleh melihat data sehingga enam bulan ke belakang.',
    ] },
    { h: 'Siapa yang memprosesnya, dan di mana', p: [
      'Supabase Inc. (pangkalan data) menyimpan data di rantau Singapuranya. Cloudflare Inc. (hos, semakan bot, kiraan lawatan) menyampaikan aplikasi dari rangkaian globalnya, jadi permintaan mungkin melalui pelayan di luar Malaysia dan Singapura. Kedua-duanya bertindak atas arahan kami di bawah terma pemprosesan data mereka. GitHub Inc. menyimpan kod sumber kami dan tidak menerima data pengguna.',
      'Kami memindahkan data ke luar Malaysia hanya ke tempat yang mempunyai undang-undang perlindungan data yang sebahagian besarnya serupa dengan PDPA atau di bawah perlindungan kontrak, seperti yang dikehendaki oleh seksyen 129 PDPA Malaysia dan Obligasi Had Pemindahan Singapura.',
      'Kami mendedahkan data kepada pihak berkuasa hanya apabila dikehendaki oleh undang-undang. Oleh kerana kami tidak menyimpan nama atau butiran hubungan, kami tidak dapat mengaitkan lawatan dengan seseorang.',
    ] },
    { h: 'Keselamatan dan pelanggaran', p: [
      'Pangkalan data tidak boleh dibaca dari aplikasi langsung; aplikasi hanya boleh menghantar lawatan, kiraan penggunaan dan maklum balas melalui pelayan kami, yang menyemak setiap satu. Akses disulitkan semasa penghantaran. Jika berlaku pelanggaran data yang mungkin menyebabkan kemudaratan ketara, kami akan memaklumkan Pesuruhjaya Perlindungan Data Peribadi Malaysia dalam tempoh 72 jam dan PDPC Singapura dalam tempoh 3 hari kalendar, dan memberitahu pengguna yang terjejas jika kami dapat menghubungi mereka.',
    ] },
    { h: 'Hak anda', p: [
      `Anda boleh meminta untuk mengakses atau membetulkan data peribadi anda, atau menarik balik persetujuan, dengan menulis kepada ${contact()}. Kami akan menjawab dalam tempoh 21 hari. Oleh kerana kami tidak tahu siapa anda, kami mungkin hanya dapat bertindak atas data yang dikaitkan dengan ID tanpa nama di telefon anda; "Dapatkan ID tanpa nama baharu" memadamnya serta-merta tanpa perlu menghubungi kami.`,
      `Kami berusaha mematuhi Akta Perlindungan Data Peribadi 2010 Malaysia dan Akta Perlindungan Data Peribadi 2012 Singapura. Jika anda mempunyai soalan atau kebimbangan tentang cara data anda dikendalikan, sila tulis kepada kami di ${contact()}; kami akan menelitinya dan membalas dalam masa 21 hari. Ini tidak menjejaskan sebarang hak anda di bawah undang-undang tersebut.`,
    ] },
    { h: 'Kanak-kanak', p: [
      'Jika anda berumur bawah 18 tahun, sila minta izin ibu bapa atau penjaga sebelum menghidupkan perkongsian lokasi.',
    ] },
    { h: 'Perubahan dan bahasa', p: [
      `Kemas kini terakhir ${OPERATOR.privacyUpdated}. Kami akan memaparkan notis dalam aplikasi sebelum sebarang perubahan yang menjejaskan perkongsian lokasi. Notis ini tersedia dalam bahasa Inggeris dan Bahasa Malaysia; jika terdapat perbezaan, versi bahasa Inggeris terpakai setakat yang dibenarkan oleh undang-undang.`,
    ] },
  ],
});
