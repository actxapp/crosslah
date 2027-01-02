// "How we estimate" in four languages, kept out of the main dictionary (v1.6.8): only the How page and the build's
// SEO pages use it, so it loads with the How page instead of on the first screen.
import type { Lang } from './i18n';

const en = {
  title: 'How we estimate',
  sections: [
    { h: 'Bus and walking times', p: [
      'The bus time on the board counts only the crossing, checkpoint to checkpoint: the first checkpoint queue, the wait at its bus bay, the ride over the bridge and the second checkpoint queue. Getting to the checkpoint and the ride on afterwards are left out, so it compares fairly with walking and driving.',
      'When people nearby share their location anonymously, we use the time they actually spent in each queue. A figure is only shown when at least 5 people contributed.',
      'When there are not enough reports, we fall back to the usual time for this weekday and hour, then the bus timetable, and finally a typical-week estimate. Each part of the strip shows which source it used: solid is live, striped is an estimate.',
      'LTA data adjusts the waits: how full the next bus is, how busy the stop usually is at this hour and how crowded the MRT platforms are.',
    ] },
    { h: 'Driving times', p: [
      'The time for cars and motorbikes has two parts. Road: LTA\'s live expressway time on the BKE or AYE, plus extra time for each kilometre of slow traffic on the roads into Woodlands or Tuas (LTA speed bands). Leaving JB, the road part uses the usual time for this hour.',
      'Checkpoints and bridge: the usual queue for this weekday and hour, raised by live signs of a queue: buses near JB CIQ moving slower than usual for this hour (worked out from BAS.MY bus positions), buses on the Causeway slower than usual (LTA bus positions), LTA reports of heavy traffic at Woodlands or Tuas Checkpoint, and slow traffic on the Singapore half of the bridge heading into a checkpoint (LTA speed bands). An LTA jam report pulls a checkpoint strongly towards 15 to 45 minutes, depending on the crossing and how bad it looks. Motorbikes are assumed quicker, except in a jam. The card names the slowest part.',
      'How the signs are combined: each part (the road, each checkpoint and the bridge) is a weighted mix of the usual time for this hour and every live source that sees that part. Official LTA readings count most; the times people share count more when more people share; the camera counts count lightly, and only once a camera has a week of counts for that hour. Older readings count less, and the time settles over a few minutes instead of jumping when a reading comes or goes.',
      'Live conditions move the time: LTA traffic incidents heading the same way as you (an accident adds about 8 minutes, a road block about 12), rain at the NEA stations near the checkpoint (up to a fifth longer on the usual road time; LTA\'s live times already show it), public and school holidays in Singapore and Johor (the evening before a long weekend and the last afternoon of one are the heaviest), and the queue times people at the checkpoint share anonymously when at least 5 of them are there. Times are shown to the minute. Showers in NEA\'s 2-hour forecast slightly raise the hours ahead. Rain expected later (NEA\'s 24-hour forecast, then MET Malaysia) is marked on the hour bars.',        'When you travel by car or motorbike, crosslah! also asks TomTom for live traffic on both crossings in your direction, when you open the page and every 10 minutes while it stays open, and uses it for the car and motorbike times on your own screen only (the logo gauge and anything you share never use this reading). TomTom shows where it is slow (the road, either checkpoint or the bridge), and that part of the time is raised towards it; it never lowers a time, as it sees few phones inside the checkpoint buildings. This reading is not stored.',
      'Bus times start from the operator and LTA data and the queue reports, then take the same live conditions: buses moving slower or faster than usual on the Causeway, incidents on the way, rain, holidays, and a full next bus (you may need to wait for the one after). "Live" next to the status means at least one live reading went into the time; "Usual for this hour" means none did.',
      'Nobody measures car queues inside the checkpoints, so the result is a range marked as an estimate. Use the cameras to check the actual queue.',
      'crosslah! also reads public traffic maps every 5 minutes to judge how slow each road is, and shows the road part by part, or the km of queue before the booths, in the trip card.',
      'Where the traffic maps, or LTA\'s camera on the Causeway, show how long the car queue is, the driving time can use that length directly, at walking pace. It then counts more than the usual time and the buses.',
      'When the queue fills the whole road we can see, each kilometre can count for more time, and LTA\'s speeds further back on the BKE and the AYE can add the queue they see. If it may go on even further, the time can say "or more", such as "114+". The range can be wider when the sources do not agree.',
    ] },
    { h: 'After you cross', p: [
      'After the JB checkpoint, crosslah! shows the next bus or train to the place you pick; after Woodlands, the next bus to the MRT and the way to your home station. Bus and train times in Johor come from the official timetables on data.gov.my, looked up twice a day. Bus times at Woodlands are LTA\'s live ones. MRT and LRT times come from LTA\'s timetable and are always "about".',
      '"Live" on a JB bus means a bus of that route is at the stop now. A route shows it only after that was right for at least 8 of 10 measured departures. Once enough rides have been measured, the ride time is the middle of those instead of the timetable\'s.',
      'Trouble on the way comes from LTA\'s train alerts, MET Malaysia\'s weather warnings and our own watch on the JB buses: a route that should be on the road but was not seen for an hour is never put first. KTM and the JB buses have no official feed for trouble, so crosslah! adds a notice itself when it knows of some, with the time it was added. A JB bus or KTM timetable that has run out, or could not be checked for 3 days, shows no times.',
    ] },
    { h: 'Forecasts', p: [
      'Future hours use the usual time for that weekday and hour, with public holidays treated like Sundays and the day before like a Friday. For the next few hours the forecast leans towards what is happening now, and leans less the further ahead you look.',
      'Weather on the card is measured first: rain at the NEA gauges near the checkpoint in the last 20 minutes, and the air temperature at Woodlands Avenue 9 or Tuas South. Then NEA\'s own words for what is coming, from its 2-hour forecast and then its 24-hour forecast. NEA and MET Malaysia do not publish a chance of rain, so crosslah! does not show one.',
    ] },
    { h: 'Cameras and exchange rate', p: [
      'Camera images come from LTA and update about every 5 minutes. If a new image does not arrive or will not load, the last good one stays, with its age shown. The replay shows the frames from the last hour.',
      'crosslah! also finds the vehicles in each new camera image with an image-recognition model (Cloudflare Workers AI): cars, lorries, buses and motorbikes, and which direction\'s lanes they are in. Only each vehicle\'s rough position and type are kept, never the image. Once a camera has a week of counts for an hour, the number of vehicles queuing against the usual for that hour becomes one more sign of a queue. When a camera further back from the checkpoint sees a long queue, the wait is at least the time to crawl that far, so the estimate is raised to at least that, less any slow-down the road before it already shows.',
      'The exchange rate is Bank Negara Malaysia\'s daily noon middle rate. Money changers and banks charge their own rates.',
    ] },
    { h: 'Limits', p: [
      'Estimates can be wrong, especially during incidents, festive peaks or when few people are sharing. crosslah! is not affiliated with any government agency or operator. Always follow officers and official notices at the checkpoint.',
    ] },
  ],
};
export type HowDoc = typeof en;

const ms: HowDoc = {
  title: 'Cara kami menganggar',
  sections: [
    { h: 'Masa bas dan jalan kaki', p: [
      'Masa bas pada papan hanya mengira lintasan, dari pusat pemeriksaan ke pusat pemeriksaan: barisan pusat pemeriksaan pertama, menunggu di petak bas, perjalanan merentasi jambatan dan barisan pusat pemeriksaan kedua. Perjalanan ke pusat pemeriksaan dan perjalanan seterusnya tidak dikira, supaya ia setara dengan berjalan kaki dan memandu.',
      'Apabila orang berdekatan berkongsi lokasi tanpa nama, kami menggunakan masa sebenar mereka dalam setiap barisan. Angka hanya dipaparkan apabila sekurang-kurangnya 5 orang menyumbang.',
      'Jika laporan tidak mencukupi, kami menggunakan masa biasa untuk hari dan jam ini, kemudian jadual bas, dan akhirnya anggaran minggu biasa. Setiap bahagian jalur menunjukkan sumbernya: padu ialah langsung, berjalur ialah anggaran.',
      'Data LTA melaraskan masa menunggu: kepenuhan bas seterusnya, kesibukan biasa hentian pada jam ini dan kesesakan platform MRT.',
    ] },
    { h: 'Masa memandu', p: [
      'Masa untuk kereta dan motosikal ada dua bahagian. Jalan: masa lebuh raya langsung LTA di BKE atau AYE, ditambah masa bagi setiap kilometer trafik perlahan di jalan menuju Woodlands atau Tuas (jalur kelajuan LTA). Dari JB, bahagian jalan menggunakan masa biasa untuk jam ini.',
      'Pusat pemeriksaan dan jambatan: barisan biasa untuk hari dan jam ini, dinaikkan oleh tanda barisan secara langsung: bas berhampiran CIQ JB bergerak lebih perlahan daripada biasa untuk jam ini (dikira daripada kedudukan bas BAS.MY), bas di Tambak lebih perlahan daripada biasa (kedudukan bas LTA), laporan LTA trafik sesak di Pusat Pemeriksaan Woodlands atau Tuas, dan trafik perlahan di separuh jambatan sebelah Singapura menuju pusat pemeriksaan (jalur kelajuan LTA). Laporan sesak LTA menarik masa pusat pemeriksaan dengan kuat ke arah 15 hingga 45 minit, bergantung pada laluan dan tahap kesesakan. Motosikal dianggap lebih cepat, kecuali semasa sesak. Kad menamakan bahagian paling perlahan.',
      'Cara tanda-tanda digabungkan: setiap bahagian (jalan, setiap pusat pemeriksaan dan jambatan) ialah campuran berwajaran masa biasa untuk jam ini dan setiap sumber langsung yang melihat bahagian itu. Bacaan rasmi LTA paling berat; masa yang dikongsi orang lebih berat apabila lebih ramai berkongsi; kiraan kamera dikira sedikit sahaja, dan hanya selepas kamera mempunyai kiraan seminggu bagi jam itu. Bacaan yang lebih lama dikira kurang, dan masa berubah beransur-ansur dalam beberapa minit, bukan melompat apabila bacaan datang atau hilang.',
      'Keadaan semasa mengubah masa: insiden trafik LTA yang sehala dengan anda (kemalangan menambah kira-kira 8 minit, sekatan jalan kira-kira 12), hujan di stesen NEA berhampiran pusat pemeriksaan (sehingga seperlima lebih lama pada masa jalan biasa; masa langsung LTA sudah menunjukkannya), cuti umum dan cuti sekolah di Singapura dan Johor (petang sebelum cuti panjang dan petang terakhirnya paling sesak), dan masa barisan yang dikongsi tanpa nama oleh orang di pusat pemeriksaan apabila sekurang-kurangnya 5 orang ada di sana. Masa ditunjukkan hingga ke minit. Hujan dalam ramalan 2 jam NEA menaikkan sedikit jam-jam seterusnya. Hujan yang dijangka kemudian (ramalan 24 jam NEA, kemudian MET Malaysia) ditanda pada bar jam.',        'Apabila anda menaiki kereta atau motosikal, crosslah! juga meminta trafik langsung TomTom bagi kedua-dua laluan pada arah anda, semasa anda membuka halaman dan setiap 10 minit selagi ia terbuka, dan menggunakannya untuk masa kereta dan motosikal pada skrin anda sahaja (tolok logo dan apa-apa yang anda kongsi tidak menggunakan bacaan ini). TomTom menunjukkan di mana ia perlahan (jalan, mana-mana pusat pemeriksaan atau jambatan), dan bahagian masa itu dinaikkan ke arahnya; ia tidak pernah merendahkan masa, kerana ia melihat sedikit telefon di dalam bangunan pusat pemeriksaan. Bacaan ini tidak disimpan.',
      'Masa bas bermula daripada data pengendali dan LTA serta laporan barisan, kemudian mengambil keadaan semasa yang sama: bas di Tambak bergerak lebih perlahan atau cepat daripada biasa, insiden di laluan, hujan, cuti, dan bas seterusnya yang penuh (anda mungkin perlu menunggu bas berikutnya). "Langsung" di sebelah status bermaksud sekurang-kurangnya satu bacaan langsung digunakan; "Biasa untuk jam ini" bermaksud tiada.',
      'Tiada siapa mengukur barisan kereta di dalam pusat pemeriksaan, jadi hasilnya ialah julat yang ditanda sebagai anggaran. Gunakan kamera untuk melihat barisan sebenar.',
      'crosslah! juga membaca peta trafik awam setiap 5 minit untuk menilai sejauh mana perlahannya setiap jalan, dan menunjukkan jalan bahagian demi bahagian, atau berapa km barisan sebelum kaunter, dalam kad perjalanan.',
      'Apabila peta trafik, atau kamera LTA di Tambak, menunjukkan berapa panjang barisan kereta, masa memandu boleh menggunakan panjang itu terus, pada kelajuan berjalan kaki. Ia kemudian dikira lebih berat daripada masa biasa dan bas.',
      'Apabila barisan memenuhi seluruh jalan yang kami nampak, setiap kilometer boleh dikira lebih lama, dan kelajuan LTA lebih jauh di belakang di BKE dan AYE boleh menambah barisan yang dilihatnya. Jika barisan mungkin bersambung lebih jauh lagi, masa boleh ditulis "atau lebih", seperti "114+". Julat boleh menjadi lebih lebar apabila sumber tidak sepadan.',
    ] },
    { h: 'Selepas melintas', p: [
      'Selepas pemeriksaan JB, crosslah! menunjukkan bas atau tren seterusnya ke tempat yang anda pilih; selepas Woodlands, bas seterusnya ke MRT dan jalan ke stesen rumah anda. Masa bas dan tren di Johor datang daripada jadual waktu rasmi di data.gov.my, disemak dua kali sehari. Masa bas di Woodlands ialah masa langsung LTA. Masa MRT dan LRT datang daripada jadual waktu LTA dan sentiasa "kira-kira".',
      '"Langsung" pada bas JB bermaksud bas laluan itu berada di hentian sekarang. Sesuatu laluan hanya menunjukkannya selepas ia betul bagi sekurang-kurangnya 8 daripada 10 perlepasan yang diukur. Apabila cukup perjalanan telah diukur, masa perjalanan ialah nilai tengahnya, bukan masa dalam jadual.',
      'Masalah dalam perjalanan datang daripada makluman tren LTA, amaran cuaca MET Malaysia dan pemantauan kami sendiri terhadap bas JB: laluan yang sepatutnya berjalan tetapi tidak dilihat selama sejam tidak diletakkan di tempat pertama. KTM dan bas JB tiada suapan rasmi untuk masalah, jadi crosslah! menambah notis sendiri apabila mengetahuinya, bersama masa ia ditambah. Jadual bas JB atau KTM yang sudah tamat, atau tidak dapat disemak selama 3 hari, tidak menunjukkan masa.',
    ] },
    { h: 'Ramalan', p: [
      'Jam akan datang menggunakan masa biasa untuk hari dan jam tersebut; cuti umum dianggap seperti hari Ahad dan hari sebelumnya seperti hari Jumaat. Untuk beberapa jam terdekat, ramalan condong kepada keadaan semasa, dan semakin kurang apabila semakin jauh.',
      'Cuaca pada kad diukur dahulu: hujan di tolok NEA berhampiran pusat pemeriksaan dalam 20 minit lepas, dan suhu udara di Woodlands Avenue 9 atau Tuas South. Kemudian perkataan NEA sendiri tentang cuaca akan datang, daripada ramalan 2 jam dan kemudian ramalan 24 jamnya. NEA dan MET Malaysia tidak menerbitkan peluang hujan, jadi crosslah! tidak memaparkannya.',
    ] },
    { h: 'Kamera dan kadar pertukaran', p: [
      'Imej kamera daripada LTA dan dikemas kini lebih kurang setiap 5 minit. Jika imej baharu tidak tiba atau tidak dapat dimuatkan, imej terakhir yang baik kekal, dengan usianya ditunjukkan. Main semula menunjukkan bingkai sejam lepas.',
      'crosslah! juga mengenal pasti kenderaan dalam setiap imej kamera baharu dengan model pengecaman imej (Cloudflare Workers AI): kereta, lori, bas dan motosikal, serta lorong arah mana ia berada. Hanya kedudukan kasar dan jenis setiap kenderaan disimpan, bukan imej. Selepas kamera mempunyai kiraan seminggu bagi sesuatu jam, bilangan kenderaan yang beratur berbanding biasa pada jam itu menjadi satu lagi tanda barisan. Apabila kamera yang lebih jauh dari pusat pemeriksaan melihat barisan panjang, masa menunggu sekurang-kurangnya masa untuk merangkak sejauh itu, jadi anggaran dinaikkan sekurang-kurangnya kepada masa itu, ditolak kelambatan yang sudah ditunjukkan oleh jalan sebelumnya.',
      'Kadar pertukaran ialah kadar tengah harian tengah hari Bank Negara Malaysia. Pengurup wang dan bank mengenakan kadar sendiri.',
    ] },
    { h: 'Had', p: [
      'Anggaran boleh salah, terutamanya semasa insiden, musim perayaan atau apabila sedikit orang berkongsi. crosslah! tidak bergabung dengan mana-mana agensi kerajaan atau pengendali. Sentiasa ikut arahan pegawai dan notis rasmi di pusat pemeriksaan.',
    ] },
  ],
};

const zh: HowDoc = {
  title: '我们如何估算',
  sections: [
    { h: '巴士和步行时间', p: [
              '看板上的巴士时间只计算过关本身，关卡到关卡：第一个关卡排队、在巴士候车区等车、过桥车程和第二个关卡排队。前往关卡和之后的路程不计算在内，方便与步行和驾车比较。',
      '附近的人匿名分享位置时，我们采用他们在每段排队中实际花费的时间。至少有 5 人贡献时才会显示数字。',
      '报告不足时，我们依次采用本星期几该时段的通常时间、巴士时刻表，最后是平常一周的估计。时间条的每一段都标明来源：实色为实时，斜纹为估计。',
      'LTA 数据会调整候车时间：下一班巴士的载客情况、车站在该时段的通常人流，以及地铁月台的拥挤程度。',
    ] },
    { h: '驾车时间', p: [
      '汽车和摩托车的时间分为两部分。道路：LTA 的 BKE 或 AYE 实时高速公路时间，加上通往兀兰或大士的道路上每公里缓慢车流的额外时间（LTA 车速数据）。从新山出发时，道路部分采用该时段的通常时间。',
      '关卡与桥：本星期几该时段的平常排队时间，并会因实时排队迹象而提高：新山 CIQ 附近的巴士比该时段平常慢（根据 BAS.MY 巴士位置计算）、长堤上的巴士比平常慢（LTA 巴士位置）、LTA 报告兀兰或大士关卡交通繁忙，以及桥的新加坡一侧驶向关卡的车流缓慢（LTA 车速数据）。LTA 的拥堵报告会把关卡时间大幅拉向 15 至 45 分钟，视路线和拥堵程度而定。摩托车假定较快，拥堵时除外。卡片会标出最慢的一段。',
      '各种迹象如何结合：每一段（道路、每个关卡和桥）都是该时段平常时间与能看到该段的每个实时来源的加权组合。LTA 官方数据权重最高；分享的人越多，大家分享的时间权重越高；摄像头车辆计数只占少量权重，而且要等该摄像头在该时段有一周的计数后才使用。越旧的数据权重越低，时间会在几分钟内逐渐调整，不会因数据出现或消失而跳动。',
      '实时情况会改变时间：与您同方向的 LTA 交通事故（车祸约加 8 分钟，封路约加 12 分钟）、关卡附近 NEA 雨量站的降雨（平常道路时间最多增加五分之一；LTA 的实时时间已反映降雨）、新加坡和柔佛的公共假期与学校假期（长周末前一晚和最后一天下午最拥挤），以及至少 5 人在关卡时匿名分享的排队时间。时间精确到分钟。NEA 2 小时预报中的阵雨会略微提高接下来几个小时的时间。稍后预计的降雨（NEA 24 小时预报，其后为 MET Malaysia）会在小时柱上标出。',        '当您开车或骑摩托车时，crosslah! 还会向 TomTom 查询您这个方向两条通道的实时路况：打开页面时查询一次，保持打开时每 10 分钟一次，只用于您自己屏幕上的汽车和摩托车时间（标志仪表和您分享的内容不使用这项数据）。TomTom 会显示哪里慢（道路、任一关卡或桥上），该部分的时间会随之提高；它从不缩短时间，因为关卡大楼内的手机信号很少。这项数据不会被保存。',
      '巴士时间以运营商和 LTA 数据及排队报告为基础，再加入相同的实时情况：长堤上的巴士比平常慢或快、途中事故、下雨、假期，以及下一班巴士已满（可能要等下一班）。状态旁的“实时”表示至少用了一项实时数据；“此时段的平常情况”表示没有。',
      '没有人测量关卡内的汽车排队，因此结果以范围显示并标为估计。请通过摄像头查看实际排队情况。',
      'crosslah! 也会每 5 分钟读取公开的交通地图，判断每条路有多慢，并在行程卡中逐段显示路况，或显示检查亭前排队有多少公里。',
      '当交通地图或 LTA 在长堤的摄像头显示车龙有多长时，驾车时间可以直接按这个长度、以步行速度计算，权重高于平常时间和巴士数据。',
      '当车龙占满我们看得到的整段路时，每公里可能会按更长的时间计算，LTA 在 BKE 和 AYE 更后方的车速也可能补上它看到的车龙。如果车龙可能还要更长，时间可能会写成“或更久”，例如“114+”。各来源不一致时，范围可能会更宽。',
    ] },
    { h: '过关之后', p: [
      '过了新山关卡，crosslah! 会显示去您所选地点的下一班巴士或火车；过了兀兰关卡，会显示去地铁站的下一班巴士，以及回家车站的路线。柔佛的巴士和火车时间来自 data.gov.my 的官方时刻表，每天核对两次。兀兰的巴士时间是 LTA 的实时数据。地铁和轻轨时间来自 LTA 的时刻表，一律是“大约”。',
      '新山巴士旁的“实时”，表示这条路线现在有巴士停在车站。只有在测得的 10 次发车中至少 8 次准确，这条路线才会显示“实时”。测到足够多的车程后，车程时间取它们的中间值，不再用时刻表的时间。',
      '路上的状况来自 LTA 的地铁通报、MET Malaysia 的天气警告，以及我们自己对新山巴士的观察：应该有车却一小时没看到的路线，不会排在第一位。KTM 和新山巴士没有官方的状况数据，所以 crosslah! 得知时会自己加上通知，并写明加上的时间。新山巴士或 KTM 的时刻表如果已到期，或 3 天无法核对，就不显示时间。',
    ] },
    { h: '预测', p: [
      '未来时段采用该星期几该时段的通常时间；公共假期按星期日计算，假期前一天按星期五计算。未来几小时的预测会偏向当前情况，越往后偏向越少。',
      '卡片上的天气先显示实测：关卡附近 NEA 雨量计过去 20 分钟的降雨，以及兀兰 9 道或大士南的气温。然后是 NEA 对未来天气的描述，先用 2 小时预报，再用 24 小时预报。NEA 和 MET Malaysia 都不公布降雨概率，因此 crosslah! 不显示。',
    ] },
    { h: '摄像头和汇率', p: [
      '摄像头图片来自 LTA，约每 5 分钟更新。如果新图片没有送达或无法加载，会保留最后一张正常的图片并显示其时间。回放显示过去一小时的画面。',
      'crosslah! 还会用图像识别模型（Cloudflare Workers AI）识别每张新摄像头图片中的车辆：汽车、罗厘、巴士和摩托车，以及它们在哪个方向的车道上。只保存每辆车的大致位置和类型，不保存图片。摄像头在某个时段有一周的计数后，排队车辆数与该时段平常数量的比较会成为另一个排队迹象。如果离关卡较远的摄像头也看到长长的车龙，等候时间至少是缓慢驶过这段距离所需的时间，因此估计会提高到至少这个时间（扣除前方道路已显示的拥堵时间）。',
      '汇率为马来西亚国家银行每日中午中间价。兑换商和银行收取各自的汇率。',
    ] },
    { h: '局限', p: [
      '估计可能有误，尤其是在发生事故、节日高峰或分享人数较少时。crosslah! 与任何政府机构或营运商均无关联。请始终遵从关卡官员和官方通告。',
    ] },
  ],
};

const ta: HowDoc = {
  title: 'நாங்கள் எவ்வாறு மதிப்பிடுகிறோம்',
  sections: [
    { h: 'பேருந்து மற்றும் நடை நேரங்கள்', p: [
              'பலகையில் உள்ள பேருந்து நேரம் கடப்பதை மட்டுமே கணக்கிடுகிறது, சாவடி முதல் சாவடி வரை: முதல் சாவடி வரிசை, அதன் பேருந்து நிறுத்தத்தில் காத்திருப்பு, பாலத்தைக் கடக்கும் பயணம், இரண்டாவது சாவடி வரிசை. சாவடிக்குச் செல்வதும் பின்னர் தொடரும் பயணமும் சேர்க்கப்படவில்லை, எனவே நடை மற்றும் வாகன நேரங்களுடன் நியாயமாக ஒப்பிடலாம்.',
      'அருகில் உள்ளவர்கள் தங்கள் இருப்பிடத்தைப் பெயர் தெரியாமல் பகிரும்போது, ஒவ்வொரு வரிசையிலும் அவர்கள் உண்மையில் செலவழித்த நேரத்தைப் பயன்படுத்துகிறோம். குறைந்தது 5 பேர் பங்களித்தால் மட்டுமே எண் காட்டப்படும்.',
      'போதுமான அறிக்கைகள் இல்லாதபோது, இந்த வார நாள் மற்றும் மணிநேரத்தின் வழக்கமான நேரம், பிறகு பேருந்து கால அட்டவணை, இறுதியாக வழக்கமான வார மதிப்பீட்டைப் பயன்படுத்துகிறோம். பட்டையின் ஒவ்வொரு பகுதியும் அதன் மூலத்தைக் காட்டும்: திட நிறம் நேரடி, கோடிட்டது மதிப்பீடு.',
      'LTA தரவு காத்திருப்பை சரிசெய்கிறது: அடுத்த பேருந்து எவ்வளவு நிரம்பியுள்ளது, இந்த நேரத்தில் நிறுத்தம் வழக்கமாக எவ்வளவு நெரிசல், MRT தளங்களில் எவ்வளவு கூட்டம்.',
    ] },
    { h: 'வாகன ஓட்டும் நேரங்கள்', p: [
      'கார்கள் மற்றும் மோட்டார் சைக்கிள்களுக்கான நேரம் இரண்டு பகுதிகள். சாலை: BKE அல்லது AYE இல் LTA நேரடி விரைவுச்சாலை நேரம், உட்லண்ட்ஸ் அல்லது துவாஸ் நோக்கிய சாலைகளில் மெதுவான போக்குவரத்தின் ஒவ்வொரு கிலோமீட்டருக்கும் கூடுதல் நேரம் (LTA வேகப் பட்டைகள்). JB யிலிருந்து புறப்படும்போது, சாலைப் பகுதி இந்த மணிநேரத்தின் வழக்கமான நேரத்தைப் பயன்படுத்துகிறது.',
      'சோதனைச் சாவடிகளும் பாலமும்: இந்த வார நாள் மற்றும் மணிநேரத்தின் வழக்கமான வரிசை, நேரடி வரிசை அறிகுறிகளால் உயர்த்தப்படுகிறது: JB CIQ அருகே பேருந்துகள் இந்த மணிநேரத்தின் வழக்கத்தை விட மெதுவாக நகர்வது (BAS.MY பேருந்து இருப்பிடங்களிலிருந்து கணக்கிடப்படுகிறது), காஸ்வேயில் பேருந்துகள் வழக்கத்தை விட மெதுவாக இருப்பது (LTA பேருந்து இருப்பிடங்கள்), உட்லண்ட்ஸ் அல்லது துவாஸ் சாவடியில் கடும் நெரிசல் பற்றிய LTA அறிக்கைகள், சாவடியை நோக்கிச் செல்லும் பாலத்தின் சிங்கப்பூர் பாதியில் மெதுவான போக்குவரத்து (LTA வேகப் பட்டைகள்). LTA நெரிசல் அறிக்கை, வழியையும் நெரிசலின் அளவையும் பொறுத்து, சாவடி நேரத்தை 15 முதல் 45 நிமிடங்களை நோக்கி வலுவாக இழுக்கிறது. நெரிசல் தவிர மற்ற நேரங்களில் மோட்டார் சைக்கிள்கள் விரைவானவை என எடுத்துக்கொள்ளப்படுகிறது. மிக மெதுவான பகுதியை அட்டை குறிப்பிடுகிறது.',
      'அறிகுறிகள் எப்படி இணைக்கப்படுகின்றன: ஒவ்வொரு பகுதியும் (சாலை, ஒவ்வொரு சாவடி, பாலம்) இந்த மணிநேரத்தின் வழக்கமான நேரத்தையும் அந்தப் பகுதியைப் பார்க்கும் ஒவ்வொரு நேரடி மூலத்தையும் எடையிட்டுக் கலந்த கலவை. அதிகாரபூர்வ LTA தரவுக்கு அதிக எடை; அதிகமானோர் பகிரும்போது பகிரப்பட்ட நேரங்களுக்கு அதிக எடை; கேமரா எண்ணிக்கைகளுக்குக் குறைந்த எடை, அதுவும் அந்த மணிநேரத்துக்கு ஒரு வார எண்ணிக்கைகள் சேர்ந்த பிறகே. பழைய அளவீடுகளுக்குக் குறைந்த எடை; ஒரு அளவீடு வரும்போதோ மறையும்போதோ நேரம் தாவாமல் சில நிமிடங்களில் படிப்படியாக மாறுகிறது.',
      'நேரடி நிலைமைகள் நேரத்தை மாற்றுகின்றன: நீங்கள் செல்லும் திசையில் உள்ள LTA போக்குவரத்துச் சம்பவங்கள் (விபத்து சுமார் 8 நிமிடம், சாலை மூடல் சுமார் 12 நிமிடம் சேர்க்கும்), சாவடி அருகே உள்ள NEA நிலையங்களில் மழை (வழக்கமான சாலை நேரம் ஐந்தில் ஒரு பங்கு வரை கூடும்; LTA நேரடி நேரங்கள் ஏற்கெனவே அதைக் காட்டுகின்றன), சிங்கப்பூர் மற்றும் ஜொகூர் பொது விடுமுறைகள், பள்ளி விடுமுறைகள் (நீண்ட வார இறுதிக்கு முந்தைய மாலையும் அதன் கடைசி மதியமும் மிக நெரிசலானவை), குறைந்தது 5 பேர் சாவடியில் இருக்கும்போது அவர்கள் பெயர் தெரியாமல் பகிரும் வரிசை நேரம். நேரங்கள் நிமிடத் துல்லியத்தில் காட்டப்படுகின்றன. NEA வின் 2 மணிநேர முன்னறிவிப்பில் உள்ள மழை வரும் மணிநேரங்களைச் சற்று உயர்த்தும். பின்னர் எதிர்பார்க்கப்படும் மழை (NEA வின் 24 மணிநேர முன்னறிவிப்பு, பிறகு MET Malaysia) மணிநேரப் பட்டைகளில் குறிக்கப்படும்.',        'நீங்கள் கார் அல்லது மோட்டார் சைக்கிளில் சென்றால், crosslah! உங்கள் திசையில் உள்ள இரண்டு வழிகளின் நேரடிப் போக்குவரத்தையும் TomTom இடம் கேட்கிறது: பக்கத்தைத் திறக்கும்போது ஒருமுறையும், திறந்திருக்கும் வரை 10 நிமிடங்களுக்கு ஒருமுறையும்; இது உங்கள் திரையில் உள்ள கார், மோட்டார் சைக்கிள் நேரங்களுக்கு மட்டுமே (லோகோ அளவீடும் நீங்கள் பகிர்வதும் இந்தத் தரவைப் பயன்படுத்துவதில்லை). TomTom எங்கே மெதுவாக உள்ளது என்று காட்டுகிறது (சாலை, ஏதேனும் ஒரு சாவடி அல்லது பாலம்); நேரத்தின் அந்தப் பகுதி அதை நோக்கி உயர்த்தப்படுகிறது. சாவடிக் கட்டடங்களுக்குள் குறைவான தொலைபேசிகளையே அது பார்ப்பதால், அது ஒருபோதும் நேரத்தைக் குறைப்பதில்லை. இந்தத் தரவு சேமிக்கப்படுவதில்லை.',
      'பேருந்து நேரங்கள் இயக்குநர், LTA தரவு மற்றும் வரிசை அறிக்கைகளில் இருந்து தொடங்கி, அதே நேரடி நிலைமைகளைச் சேர்க்கின்றன: காஸ்வேயில் பேருந்துகள் வழக்கத்தை விட மெதுவாகவோ வேகமாகவோ செல்வது, வழியில் சம்பவங்கள், மழை, விடுமுறைகள், அடுத்த பேருந்து நிறைந்திருப்பது (அடுத்ததற்குக் காத்திருக்க வேண்டியிருக்கலாம்). நிலைக்கு அருகில் "நேரடி" என்றால் குறைந்தது ஒரு நேரடித் தரவு பயன்பட்டது; "இந்த மணிநேர வழக்கம்" என்றால் இல்லை.',
      'சோதனைச் சாவடிகளுக்குள் கார் வரிசையை யாரும் அளவிடுவதில்லை, எனவே முடிவு மதிப்பீடு எனக் குறிக்கப்பட்ட வரம்பாகக் காட்டப்படுகிறது. உண்மையான வரிசையைப் பார்க்க கேமராக்களைப் பயன்படுத்துங்கள்.',
      'ஒவ்வொரு சாலையும் எவ்வளவு மெதுவாக உள்ளது என்பதை அறிய crosslah! ஒவ்வொரு 5 நிமிடமும் பொது போக்குவரத்து வரைபடங்களையும் படிக்கிறது; பயண அட்டையில் சாலையைப் பகுதி பகுதியாகவோ, வரிசையை கி.மீ-இலோ காட்டுகிறது.',
      'போக்குவரத்து வரைபடங்களோ காஸ்வேயில் உள்ள LTA கேமராவோ கார் வரிசை எவ்வளவு நீளம் என்பதைக் காட்டும்போது, ஓட்டும் நேரம் அந்த நீளத்தை நேரடியாக, நடை வேகத்தில் கணக்கிடலாம். அப்போது வழக்கமான நேரத்தையும் பேருந்துகளையும் விட அதற்கு அதிக எடை.',
      'நாங்கள் பார்க்கும் சாலை முழுவதும் வரிசை நிரம்பும்போது, ஒவ்வொரு கிலோமீட்டருக்கும் கூடுதல் நேரம் கணக்கிடப்படலாம்; BKE, AYE-இல் இன்னும் பின்னால் LTA காட்டும் வேகங்கள் அங்குள்ள வரிசையையும் சேர்க்கலாம். வரிசை அதையும் தாண்டி நீளக்கூடும் என்றால், நேரம் "114+" போல "அல்லது கூடுதல்" என்று காட்டப்படலாம். ஆதாரங்கள் ஒத்துப்போகாதபோது வரம்பு அகலமாகலாம்.',
    ] },
    { h: 'எல்லையைக் கடந்த பிறகு', p: [
      'JB சோதனைச் சாவடிக்குப் பிறகு, நீங்கள் தேர்ந்தெடுக்கும் இடத்திற்கான அடுத்த பேருந்து அல்லது ரயிலை crosslah! காட்டுகிறது; Woodlands-க்குப் பிறகு, MRT-க்கான அடுத்த பேருந்தையும் உங்கள் வீட்டு நிலையத்திற்கான வழியையும் காட்டுகிறது. ஜொகூரின் பேருந்து, ரயில் நேரங்கள் data.gov.my-இல் உள்ள அதிகாரபூர்வ கால அட்டவணைகளிலிருந்து வருகின்றன; அவை நாளுக்கு இருமுறை சரிபார்க்கப்படுகின்றன. Woodlands பேருந்து நேரங்கள் LTA-வின் நேரலை நேரங்கள். MRT, LRT நேரங்கள் LTA-வின் கால அட்டவணையிலிருந்து வருகின்றன; அவை எப்போதும் "சுமார்" தான்.',
      'JB பேருந்தின் அருகில் "நேரலை" என்றால், அந்த வழித்தடப் பேருந்து இப்போது நிறுத்தத்தில் உள்ளது. அளவிட்ட 10 புறப்பாடுகளில் குறைந்தது 8 சரியாக இருந்த பிறகே ஒரு வழித்தடம் இதைக் காட்டும். போதுமான பயணங்கள் அளவிடப்பட்ட பிறகு, பயண நேரம் கால அட்டவணைக்குப் பதிலாக அவற்றின் நடு மதிப்பு.',
      'வழியில் உள்ள சிக்கல்கள் LTA-வின் ரயில் அறிவிப்புகள், MET Malaysia வானிலை எச்சரிக்கைகள், JB பேருந்துகளை நாங்கள் கவனிப்பது ஆகியவற்றிலிருந்து வருகின்றன: ஓட வேண்டியும் ஒரு மணி நேரமாகக் காணப்படாத வழித்தடம் முதலிடத்தில் காட்டப்படாது. KTM மற்றும் JB பேருந்துகளுக்குச் சிக்கல்களைச் சொல்லும் அதிகாரபூர்வ தரவு இல்லை; எனவே தெரியவரும்போது crosslah! தானே ஓர் அறிவிப்பைச் சேர்க்கிறது, சேர்த்த நேரத்துடன். காலாவதியான அல்லது 3 நாட்களாகச் சரிபார்க்க முடியாத JB பேருந்து அல்லது KTM கால அட்டவணை நேரங்களைக் காட்டாது.',
    ] },
    { h: 'முன்னறிவிப்புகள்', p: [
      'எதிர்கால மணிநேரங்கள் அந்த வார நாள் மற்றும் மணிநேரத்தின் வழக்கமான நேரத்தைப் பயன்படுத்துகின்றன; பொது விடுமுறைகள் ஞாயிறு போலவும், அதற்கு முந்தைய நாள் வெள்ளி போலவும் கருதப்படும். அடுத்த சில மணிநேரங்களுக்கு முன்னறிவிப்பு தற்போதைய நிலையை நோக்கிச் சாய்கிறது; தொலைவில் பார்க்கப் பார்க்க அது குறைகிறது.',
      'அட்டையில் உள்ள வானிலை முதலில் அளவீடுகளைக் காட்டுகிறது: கடந்த 20 நிமிடங்களில் சாவடி அருகே NEA மழைமானிகளில் பதிவான மழை, உட்லண்ட்ஸ் அவென்யூ 9 அல்லது துவாஸ் சவுத்தில் காற்று வெப்பநிலை. பிறகு வரவிருப்பது பற்றி NEA வின் சொற்கள், முதலில் 2 மணிநேர முன்னறிவிப்பு, பிறகு 24 மணிநேர முன்னறிவிப்பு. NEA வும் MET Malaysia வும் மழை வாய்ப்பு சதவீதத்தை வெளியிடுவதில்லை, எனவே crosslah! அதைக் காட்டுவதில்லை.',
    ] },
    { h: 'கேமராக்கள் மற்றும் நாணய விகிதம்', p: [
      'கேமரா படங்கள் LTA இலிருந்து வருகின்றன, சுமார் 5 நிமிடங்களுக்கு ஒருமுறை புதுப்பிக்கப்படுகின்றன. புதிய படம் வரவில்லை அல்லது ஏற்றப்படவில்லை என்றால், கடைசியாகச் சரியாக வந்த படம் அதன் நேரத்துடன் காட்டப்படும். மறுஒளிபரப்பு கடந்த ஒரு மணிநேரப் படங்களைக் காட்டுகிறது.',
      'ஒவ்வொரு புதிய கேமரா படத்திலும் உள்ள வாகனங்களை crosslah! ஒரு பட அடையாள மாதிரியால் (Cloudflare Workers AI) கண்டறிகிறது: கார்கள், லாரிகள், பேருந்துகள், மோட்டார் சைக்கிள்கள், அவை எந்தத் திசைப் பாதையில் உள்ளன என்பதும். ஒவ்வொரு வாகனத்தின் தோராயமான இடமும் வகையும் மட்டுமே சேமிக்கப்படும், படம் அல்ல. ஒரு கேமராவுக்கு ஒரு மணிநேரத்துக்கான ஒரு வார எண்ணிக்கைகள் சேர்ந்ததும், அந்த மணிநேர வழக்கத்துடன் ஒப்பிட்டு வரிசையில் நிற்கும் வாகனங்களின் எண்ணிக்கை மேலும் ஒரு வரிசை அறிகுறியாகிறது. சோதனைச் சாவடியிலிருந்து தொலைவில் உள்ள கேமரா நீண்ட வரிசையைக் கண்டால், அவ்வளவு தூரம் மெதுவாக ஊர்ந்து செல்லும் நேரமாவது காத்திருக்க வேண்டும்; எனவே மதிப்பீடு குறைந்தது அந்த நேரத்திற்கு உயர்த்தப்படுகிறது (அதற்கு முன் உள்ள சாலை ஏற்கெனவே காட்டும் தாமதம் கழிக்கப்படும்).',
      'நாணய விகிதம் பேங்க் நெகாரா மலேசியாவின் தினசரி மதிய நடு விகிதம். நாணய மாற்றுநர்களும் வங்கிகளும் தங்கள் சொந்த விகிதங்களை வசூலிக்கின்றனர்.',
    ] },
    { h: 'வரம்புகள்', p: [
      'மதிப்பீடுகள் தவறாக இருக்கலாம், குறிப்பாக விபத்துகள், பண்டிகை நெரிசல் அல்லது சிலர் மட்டுமே பகிரும்போது. crosslah! எந்த அரசு நிறுவனத்துடனும் இயக்குநருடனும் தொடர்புடையது அல்ல. சோதனைச் சாவடியில் எப்போதும் அதிகாரிகளையும் அதிகாரப்பூர்வ அறிவிப்புகளையும் பின்பற்றவும்.',
    ] },
  ],
};

export const HOW: Record<Lang, HowDoc> = { en, ms, zh, ta };
