import { describe, expect, it } from 'vitest';
import { DICTS, type Lang } from './i18n';
import { HOW } from './i18n-how';
import { SHARE_WORDS } from './i18n-share';
import { CKPT_NAMES, withPlainName } from './places';
import { CROSSING_WORDS } from './i18n-crossing';
import { REASON_KEYS } from './drive';
import { PLAN_WORDS } from './i18n-plan';
import { ONWARD_WORDS } from './i18n-onward';
import { KINDS } from './daykind';

describe('every live source has its words in every language (review, 18 Dec 2026)', () => {
  for (const [lang, t] of Object.entries(DICTS)) {
    it(`${lang}: reason chips and the live tooltip name each source`, () => {
      for (const k of REASON_KEYS) {
        expect(t.why[k], `why.${k}`).toBeTruthy();
        expect(t.liveSig[k], `liveSig.${k}`).toBeTruthy();
      }
      expect(t.liveSig.road).toBeTruthy();
    });
  }
});

describe('How page TomTom wording (v1.1.4 places the delay on road, checkpoints or bridge)', () => {
  const old = ['never a checkpoint queue already counted', 'hanya boleh memanjangkan bahagian jalan', '其延误只会延长道路部分', 'சாலைப் பகுதியை மட்டுமே நீட்டிக்கும்'];
  for (const [lang, t] of Object.entries(DICTS)) {
    it(`${lang}: no longer says TomTom only lengthens the road`, () => {
      const all = JSON.stringify(HOW[lang as Lang]);
      for (const o of old) expect(all).not.toContain(o);
      expect(all).toContain('TomTom');
    });
  }
});

describe('checkpoint names', () => {
  it('names every checkpoint plainly, never a bare "CIQ"', () => {
    for (const lang of ['en', 'ms', 'zh', 'ta'] as const) {
      const d = DICTS[lang];
      for (const k of ['placeWdl', 'placeTuas', 'placeJbCiq', 'placeKsab'] as const) expect(d[k]).not.toMatch(/CIQ/);
      for (const name of Object.values(CKPT_NAMES)) expect(name[lang]).not.toMatch(/CIQ/);
      for (const k of ['ckBsi', 'ckKsab', 'ckWoodlands', 'ckTuas'] as const) expect(CROSSING_WORDS[lang][k]).not.toMatch(/CIQ/);
    }
    expect(DICTS.en.placeJbCiq).toBe('JB checkpoint (BSI)');
    expect(DICTS.en.placeKsab).toBe('JB checkpoint (KSAB)');
  });
  it('gives the JB checkpoints a plain name on top of the place data', () => {
    expect(withPlainName({ id: 'my_bsi_arr', name: { en: 'BSI / JB CIQ (arrival)' } } as never).name.en).toBe('JB checkpoint (BSI) · arrival');
    // one name per checkpoint: the zone names start with the same words as the place names, in every language
    for (const lang of ['en', 'ms', 'zh', 'ta'] as const) {
      expect(CKPT_NAMES.my_bsi_dep![lang].startsWith(DICTS[lang].placeJbCiq)).toBe(true);
      expect(CKPT_NAMES.my_ksab_arr![lang].startsWith(DICTS[lang].placeKsab)).toBe(true);
      expect(CROSSING_WORDS[lang].ckKsab.replace(/[（）]/g, (b) => (b === '（' ? ' (' : ')'))).toBe(DICTS[lang].placeKsab);
    }
    const other = { id: 'sg_woodlands_arr', name: { en: 'Woodlands Checkpoint (arrival)' } } as never;
    expect(withPlainName(other)).toBe(other);
  });
});

describe('the road readings are named as a source (v1.6.6)', async () => {
  const { terms } = await import('../legal/terms');
  const { credits } = await import('../legal/credits');
  const LINE = 'crosslah! also reads public traffic maps every 5 minutes to judge how slow each road is';
  const flat = (d: { sections: { p: string[] }[] }) => d.sections.flatMap((s) => s.p).join(' ');
  it('in every language, in "How we estimate" under driving times', () => {
    expect(HOW.en.sections[1]!.p.some((p) => p.includes(LINE))).toBe(true);
    for (const [lang, t] of Object.entries(DICTS)) {
      expect(HOW[lang as Lang].sections[1]!.p.some((p) => p.includes('crosslah!') && /5/.test(p) && p.length < 220), lang).toBe(true);
    }
  });
  it('in the Terms (English and Malay) and the credits', () => {
    expect(flat(terms('en'))).toContain(LINE);
    expect(flat(terms('ms'))).toContain('crosslah! juga membaca peta trafik awam');
    expect(flat(credits())).toContain(LINE);
  });
});

describe('the road part by part (v1.6.7)', async () => {
  const { credits } = await import('../legal/credits');
  it('ta: the two-crossings line compares', () => {
    const ta = DICTS.ta!;
    expect(ta.bothClearer('X')).toContain('மற்றதை விட'); // "than the other"
  });
  const flat = (d: { sections: { p: string[] }[] }) => d.sections.flatMap((s) => s.p).join(' ');
  for (const [lang, t] of Object.entries(DICTS)) {
    it(`${lang}: has every road word`, () => {
      expect(t.roadLvl).toHaveLength(4);
      expect(t.roadLvlIn).toHaveLength(4);
      for (const w of [...t.roadLvl, ...t.roadLvlIn, t.bridgeSubj, t.bridgeWhere, t.worseH, t.easingH,
        t.boardRoadClear, t.bothH, t.bothSame, t.srcMaps, ...Object.values(t.ckShort), t.roadIn('x'), t.beforeSg, t.beforeJb,
        t.queueToJb, t.queueToSg, t.queueNone, t.queueSame, t.queueNoneBoth, t.jbShort, t.queueKmLen('1.2'), t.queueAbout('1.2'), t.queueBefore('x'), t.queueWas(true, 'x'), t.queueWas(false, 'x'), t.queueShorter('x'), t.queueKm(1.2, 'all'), t.queueKm(1.2, 'least'), t.queueLeast('1.2'), t.queueBridge, t.queueBridgeSame, t.queueBridgeNone, t.queueBridgeShorter('x'),
        t.roadToSubj('x'), t.roadToWhere('x'), t.roadToShort('x'), t.changeBody('a', 'b', 'c', 5), t.boardRoad('a', 'b'), t.bothClearer('x')]) {
        expect(w.trim().length, lang).toBeGreaterThan(0);
        expect(w).not.toMatch(/Crosslah/);
      }
    });
    it(`${lang}: the words under the stage numbers stay short enough for a 360 px phone`, () => {
      for (const w of [t.roadIn(t.roadLvl[3]!)]) {
        expect([...w].length, `${lang}: ${w}`).toBeLessThanOrEqual(lang === 'ta' ? 34 : 24);
      }
    });
  }
  it('en wording', () => {
    const t = DICTS.en;
    expect(t.boardRoad('slow', t.bridgeWhere)).toBe('Road: slow on the bridge');
    expect(t.boardRoad('slowing', t.roadToShort('KSAB'))).toBe('Road: slowing to KSAB');
    expect(t.changeBody(t.bridgeSubj, 'slowing', 'slow', 10)).toBe('the bridge went from slowing to slow 10 min ago');
    expect(t.roadIn('Clear')).toBe('Road in: Clear');
  });
  it('How says the trip card shows the road part by part', () => {
    expect(HOW.en.sections[1]!.p).toContain('crosslah! also reads public traffic maps every 5 minutes to judge how slow each road is, and shows the road part by part, or the km of queue before the booths, in the trip card.');
  });
  it('Credits no longer says the maps are not shown, and says only crosslah!\'s own words are', () => {
    expect(flat(credits())).toContain("crosslah! also reads public traffic maps every 5 minutes to judge how slow each road is. The maps themselves are never shown: the app shows crosslah!'s own word for each part of a trip (clear, slowing, slow or jammed) or how many km of queue crosslah! works out from them, and the driving times use how much slower or quicker than usual each part is.");
    expect(flat(credits())).not.toContain('The maps are not shown in the app');
  });
});

describe('the queue length is named (v1.6.14)', async () => {
  const { credits } = await import('../legal/credits');
  it('in every language, right after the traffic maps line', () => {
    const at = HOW.en.sections[1]!.p.findIndex((p) => p.includes('public traffic maps every 5 minutes'));
    expect(HOW.en.sections[1]!.p[at + 1]).toBe("Where the traffic maps, or LTA's camera on the Causeway, show how long the car queue is, the driving time can use that length directly, at walking pace. It then counts more than the usual time and the buses.");
    const all = Object.keys(DICTS).map((lang) => HOW[lang as Lang].sections[1]!.p);
    for (const p of all) {
      expect(p).toHaveLength(HOW.en.sections[1]!.p.length);
      expect(p[at + 1]).toContain('LTA');
      expect(p[at + 1]).not.toContain('TomTom'); // the close-up maps are gone (v1.6.16)
    }
    expect(new Set(all.map((p) => p[at + 1])).size).toBe(all.length);
  });
  it('what the page says about not storing or sharing TomTom is only about the live reading for your own screen', () => {
    for (const lang of Object.keys(DICTS)) expect(JSON.stringify(HOW[lang as Lang])).not.toMatch(/never use TomTom|TomTom\\?'s figures are not stored|tidak menggunakan TomTom|Angka TomTom tidak|不使用 TomTom|TomTom 的数据不会|TomTom-ஐப் பயன்படுத்துவதில்லை|TomTom தரவு சேமிக்கப்படுவதில்லை/);
  });
  it('in the credits', () => {
    expect(credits().sections.flatMap((s) => s.p).join(' ')).toContain('They can also use how long the car queue on the maps is.');
    expect(credits().sections.find((s) => s.h === 'Road condition')!.p).toHaveLength(1); // no close-up maps since v1.6.16
  });
});

describe('v1.6.8 share sheet words', () => {
  const LOOK_IDS = ['classic', 'night', 'strait', 'big', 'flap', 'kopi', 'stamp', 'festive'] as const;
  for (const lang of ['en', 'ms', 'zh', 'ta'] as const) {
    it(`${lang}: every sheet word, the brand in lower case, chip names short`, () => {
      const t = SHARE_WORDS[lang];
      for (const w of [t.sendLink, t.sharePicture, t.sheetTitle, t.sheetTimes, t.sheetTrip, t.lookLabel, t.making, t.saveToPhone, t.tripNotice, t.noPicture]) {
        expect(w.length, lang).toBeGreaterThan(0);
        expect(w).not.toContain('Crosslah');
      }
      expect(t.tripNotice).toContain('crosslah!');
      for (const k of LOOK_IDS) {
        expect(t.lookNames[k].length, `${lang} ${k}`).toBeGreaterThan(0);
        expect(t.lookShort[k].length, `${lang} ${k}`).toBeLessThanOrEqual(9);
      }
    });
  }
  it('en wording', () => {
    expect([SHARE_WORDS.en.sendLink, SHARE_WORDS.en.sharePicture, SHARE_WORDS.en.sheetTitle, SHARE_WORDS.en.lookNames.flap, SHARE_WORDS.en.lookShort.stamp]).toEqual(['Send link', 'Share picture', 'Share a picture', 'Departures', 'Stamps']);
  });
});

describe('v1.6.8 bus bridge words', () => {
  for (const lang of ['en', 'ms', 'zh', 'ta'] as const) {
    it(`${lang}: has every bridge word, the board one short`, () => {
      const t = DICTS[lang];
      for (const w of [t.boardBridgeClear, t.bothBridgeH, t.bothBridgeClearer('Causeway'), t.bothBridgeSame]) expect(w.length, lang).toBeGreaterThan(0);
      expect(t.boardBridgeClear.length).toBeLessThanOrEqual(28);
      expect(t.bothBridgeClearer('Causeway')).toContain('Causeway');
    });
  }
  it('en wording', () => {
    const t = DICTS.en;
    expect([t.boardBridgeClear, t.bothBridgeClearer('Causeway')]).toEqual(['Bridge: clear', 'The Causeway bridge is clearer right now']);
  });
});

describe('Privacy Notice on share pictures (v1.6.8)', () => {
  it('en and ms mention a crossing still under way and that the picture is made on the phone', async () => {
    const { privacy } = await import('../legal/privacy');
    const flat = (lang: 'en' | 'ms') => privacy(lang).sections.flatMap((s) => s.p).join(' ');
    expect(flat('en')).toContain("Sharing a crossing as an image, including one still under way (where crosslah! last saw you and when), is your choice, through your phone's share sheet; the picture is made on your phone.");
    expect(flat('ms')).toContain('termasuk yang masih berlangsung (tempat crosslah! terakhir melihat anda dan bila)');
    expect(flat('ms')).toContain('gambar itu dibuat dalam telefon anda');
    expect(flat('en')).toContain('Last updated 1 January 2027.');
    expect(flat('ms')).toContain('Kemas kini terakhir 1 January 2027.');
  });
  it('en and ms say that Cloudflare counts visits, without cookies (v1.6.15; the script is allowed in build/headers.ts)', async () => {
    const { privacy } = await import('../legal/privacy');
    const flat = (lang: 'en' | 'ms') => privacy(lang).sections.flatMap((s) => s.p).join(' ');
    expect(flat('en')).toMatch(/Cloudflare Web Analytics counts visits.*It uses no cookies and stores nothing on your phone\./);
    expect(flat('ms')).toMatch(/Cloudflare Web Analytics mengira lawatan.*Ia tidak menggunakan kuki dan tidak menyimpan apa-apa dalam telefon anda\./);
    // how long: not to be mixed up with the 48 hours of a visit to a checkpoint
    expect(flat('en')).toMatch(/Individual visits to a checkpoint or bus stop area: 48 hours.*Visit counts: kept by Cloudflare, where we can look back six months\./);
    expect(flat('ms')).toMatch(/Lawatan individu ke kawasan pusat pemeriksaan atau hentian bas: 48 jam.*Kiraan lawatan: disimpan oleh Cloudflare.*enam bulan/);
  });
  it('the terms keep their own date', async () => {
    const { terms } = await import('../legal/terms');
    expect(terms('en').sections.flatMap((s) => s.p).join(' ')).toContain('Last updated 24 December 2026.');
  });
});

describe('Plan words (v1.7.0)', () => {
  /** every word, functions filled with samples */
  const flat = (x: unknown): string[] => typeof x === 'string' ? [x] : typeof x === 'function' ? [(x as (...a: unknown[]) => string)('6 pm', 'jammed', 'there')] : Object.values(x as object).flatMap(flat);
  for (const lang of ['en', 'ms', 'zh', 'ta'] as const) {
    const w = PLAN_WORDS[lang];
    it(`${lang}: every word is there, the name in lower case, no arrows or dashes for "to"`, () => {
      for (const x of flat(w)) { expect(x.trim().length).toBeGreaterThan(0); expect(x).not.toMatch(/Crosslah|undefined|—|→/); }
      expect(KINDS.every((k) => w.kind[k] && w.kindSub[k])).toBe(true);
      expect(w.last7Note).toContain('crosslah!');
    });
    it(`${lang}: the usual pattern is never called a forecast`, () => {
      const f = { en: 'not a forecast', ms: 'bukan ramalan', zh: '不是预测', ta: 'கணிப்பு அல்ல' }[lang];
      for (const x of [w.kindNote('x'), w.weekEarly, w.weekNote]) expect(x).toContain(f);
    });
  }
  it('ta: names the slowest, never "very slowly"', () => {
    for (const x of flat(PLAN_WORDS.ta)) expect(x).not.toContain('மிக மெதுவாக');
    expect(PLAN_WORDS.ta.queueSay('a', 'b', 'c')).toContain('மிகவும் மெதுவான பகுதி');
  });
  it('the pin has its notice in every language and in both Privacy Notices', async () => {
    const { privacy } = await import('../legal/privacy');
    const all = (l: 'en' | 'ms') => privacy(l).sections.flatMap((s) => s.p).join(' ');
    expect(all('en')).toContain('the Map shows a pin where you are'); expect(all('ms')).toContain('Peta menunjukkan pin');
    for (const lang of ['en', 'ms', 'zh', 'ta'] as const) for (const k of ['mapMe', 'mapYou', 'shareNew'] as const) expect(CROSSING_WORDS[lang][k].length).toBeGreaterThan(0);
  });
});

describe('How, Privacy and Credits say what "after you cross" does (v1.9.0)', () => {
  it('How: a section in every language, with what Live means and who adds notices', () => {
    const live = { en: '"Live"', ms: '"Langsung"', zh: '“实时”', ta: '"நேரலை"' }, [names, every] = [['data.gov.my', 'LTA', 'MET Malaysia', 'KTM', 'crosslah!'], ['en', 'ms', 'zh', 'ta'] as const];
    for (const lang of every) {
      expect(HOW[lang].sections).toHaveLength(HOW.en.sections.length);
      const after = HOW[lang].sections[2].p.join(' ');
      for (const n of names) expect(after, `${lang} ${n}`).toContain(n);
      expect(after, lang).toContain(live[lang].slice(1, -1));
      expect(after, lang).toContain(ONWARD_WORDS[lang].live); // the word on the screen
    }
  });
  it('Privacy: the place and the home station stay on the phone, in English and Malay', async () => {
    const { privacy } = await import('../legal/privacy');
    const all = (l: 'en' | 'ms') => privacy(l).sections.flatMap((s) => s.p).join(' ');
    expect(all('en')).toContain('the place you go to in JB and your home station');
    expect(all('ms')).toContain('tempat yang anda tuju di JB dan stesen rumah anda');
  });
  it('Credits: every official source, and taxis now from data.gov.sg', async () => {
    const { credits } = await import('../legal/credits');
    const c = credits(), all = c.sections.flatMap((s) => s.p).join(' ');
    for (const x of ['gtfs-static/mybas-johor', 'gtfs-static/ktmb', 'Keretapi Tanah Melayu Berhad', 'GTFS Schedule (Train)', 'weather/warning']) expect(all).toContain(x);
    expect(c.sections[0].p[0]).not.toContain('Taxi Availability');
    expect(all).toMatch(/Taxis near the checkpoints: contains information from Taxi Availability, accessed from data\.gov\.sg/);
  });
});

describe('Words after the checkpoint (v1.9.0)', () => {
  const flat = (x: unknown): string[] => typeof x === 'string' ? [x] : typeof x === 'function' ? [(x as (...a: unknown[]) => string)(75, 12, 'there')] : Object.values(x as object).flatMap(flat);
  for (const lang of ['en', 'ms', 'zh', 'ta'] as const) {
    const w = ONWARD_WORDS[lang];
    it(`${lang}: every word is there, the name in lower case, no long dashes or arrows`, () => {
      for (const x of flat(w)) { expect(x.trim().length).toBeGreaterThan(0); expect(x).not.toMatch(/Crosslah|undefined|NaN|—|→/); }
      expect(w.byUs('1:20 pm')).toContain('crosslah!');
      expect(Object.keys(w.lines).sort()).toEqual(Object.keys(ONWARD_WORDS.en.lines).sort());
    });
    it(`${lang}: hours and minutes`, () => {
      expect(w.about(45)).toMatch(/45/); expect(w.about(120)).toMatch(/2/); expect(w.about(120)).not.toMatch(/120| 0 /); expect(w.about(154)).toMatch(/2.+34/);
    });
    it(`${lang}: a timetable time is never called live, nor a place left out`, () => {
      expect(w.live).not.toBe(w.timetable);
      for (const f of [w.nextTo, w.otherH, w.noneNow, w.askFirst, w.to, w.walkTo, w.fromNow]) expect(f('Kulai')).toContain('Kulai');
    });
  }
  it('zh: a space beside a name in Latin letters, none beside a Chinese one', () => {
    const w = ONWARD_WORDS.zh;
    expect(w.by('KSL City', '14:45')).toBe('约 14:45 到 KSL City'); expect(w.by('古来', '14:45')).toBe('约 14:45 到古来'); expect(w.fromNow('KSL City')).toBe('从 KSL City 现在出发');
  });
});
