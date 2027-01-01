import { describe, expect, it } from 'vitest';
import type { Lang } from '../lib/i18n';
import { factsOf, type Hours, type Run } from './figures';
import { MOTO_OFF_JB, MOTO_WORK_JB, OFF_JB, OFF_SG, SAMPLE, WORK_JB, WORK_SG } from './sample';
import { clockText, dayText, hourText, leadLines, pairLine, quickLine, roadsLine, slowLine, span } from './say';

const LANGS: Lang[] = ['en', 'ms', 'zh', 'ta'];
const f = (h: Hours, limit = 60) => factsOf(h, limit)!;
const flat = (n: number): Hours => Array.from({ length: 24 }, () => n);

describe('the lines under the charts, as in the approved drawings', () => {
  it('English', () => {
    expect(slowLine(f(WORK_JB), 'en')).toBe('Slowest 9 am to 1 pm and 5 to 11 pm.');
    expect(slowLine(f(OFF_JB), 'en')).toBe('Slowest 8 am to noon, with the peak at 9 am.');
    expect(slowLine(f(WORK_SG), 'en')).toBe('Slowest 5 to 9 am, with the peak at 6 am.');
    expect(slowLine(f(OFF_SG), 'en')).toBe('Slowest 4 to 11 pm, with the peak at 8 pm.');
    expect(slowLine(f(MOTO_OFF_JB, 50), 'en')).toBe('Slowest around 9 am.');
    expect(quickLine(f(WORK_JB), 'en')).toBe('Quickest before 7 am.');
    expect(quickLine(f(WORK_SG), 'en')).toBe('Quickest from 9 pm to 4 am.');
    expect(quickLine(f(OFF_SG), 'en')).toBe('Quickest 1 to 5 am.');
  });
  it('Malay, Chinese and Tamil', () => {
    expect([slowLine(f(WORK_JB), 'ms'), slowLine(f(OFF_JB), 'ms'), quickLine(f(WORK_JB), 'ms'), quickLine(f(WORK_SG), 'ms'), quickLine(f(OFF_SG), 'ms')]).toEqual([
      'Paling perlahan 9 pagi hingga 1 petang dan 5 petang hingga 11 malam.', 'Paling perlahan 8 pagi hingga tengah hari, kemuncak 9 pagi.',
      'Paling cepat sebelum 7 pagi.', 'Paling cepat 9 malam hingga 4 pagi.', 'Paling cepat 1 hingga 5 pagi.']);
    expect([slowLine(f(WORK_JB), 'zh'), slowLine(f(OFF_JB), 'zh'), slowLine(f(WORK_SG), 'zh'), quickLine(f(WORK_JB), 'zh'), quickLine(f(WORK_SG), 'zh'), quickLine(f(OFF_SG), 'zh')]).toEqual([
      '最慢：上午 9 点到下午 1 点、傍晚 5 点到晚上 11 点。', '最慢：早上 8 点到中午，上午 9 点最塞。', '最慢：早上 5 点到 9 点，早上 6 点最塞。',
      '最快：早上 7 点前。', '最快：晚上 9 点到凌晨 4 点。', '最快：凌晨 1 点到 5 点。']);
    expect([slowLine(f(WORK_JB), 'ta'), slowLine(f(OFF_JB), 'ta'), quickLine(f(WORK_JB), 'ta'), quickLine(f(WORK_SG), 'ta'), quickLine(f(OFF_SG), 'ta')]).toEqual([
      'மெதுவானது: காலை 9 முதல் மதியம் 1 வரை, மாலை 5 முதல் இரவு 11 வரை.', 'மெதுவானது: காலை 8 முதல் நண்பகல் வரை, உச்சம் காலை 9.',
      'வேகமானது: காலை 7-க்கு முன்.', 'வேகமானது: இரவு 9 முதல் அதிகாலை 4 வரை.', 'வேகமானது: அதிகாலை 1 முதல் 5 வரை.']);
  });
  it('slow all day, and much the same all day', () => {
    expect(slowLine(f(flat(70)), 'en')).toBe('Slow all day.');
    expect(slowLine(f(flat(70).map((v, h) => (h === 18 ? 110 : v))), 'en')).toBe('Slow all day, with the peak at 6 pm.');
    expect(quickLine(f(flat(20)), 'en')).toBe('About the same at any hour.');
    expect(slowLine(f(flat(20)), 'en')).toBe('');
  });
  it('one bad hour in an even day: that hour is named, and no "quickest" that is nearly all day', () => {
    const one = f(flat(20).map((v, h) => (h === 18 ? 40 : v)));
    for (const l of LANGS) expect(quickLine(one, l)).toBe('');
    expect(slowLine(one, 'en')).toBe('Slowest around 6 pm.');
    expect(leadLines(one, 'causeway', null, 'en')).toEqual(['Over the Causeway it usually takes about 20 minutes, and about 40 minutes at the busiest hour.', 'On working days it is slowest to JB around 6 pm.']);
  });
});

describe('hours in words', () => {
  it('names a half of the day once, and noon and midnight by name', () => {
    const en = (r: Run) => span(r, 'en');
    expect([en({ from: 5, to: 9 }), en({ from: 17, to: 23 }), en({ from: 22, to: 0 }), en({ from: 0, to: 3 }), en({ from: 11, to: 13 }), en({ from: 12, to: 14 }), en({ from: 22, to: 2 })])
      .toEqual(['5 to 9 am', '5 to 11 pm', '10 pm to midnight', 'midnight to 3 am', '11 am to 1 pm', 'noon to 2 pm', '10 pm to 2 am']);
  });
  it('every hour and every run has words in every language', () => {
    for (const l of LANGS) for (let a = 0; a < 24; a++) for (let b = 0; b < 24; b++) expect(`${hourText(a, l)}${span({ from: a, to: b }, l)}`).not.toMatch(/undefined|null|NaN|24/);
  });
  it('the time and the date', () => {
    expect(LANGS.map((l) => clockText(SAMPLE.at, l))).toEqual(['9:41 pm', '9:41 malam', '晚上 9:41', 'இரவு 9:41']);
    expect(clockText(Date.UTC(2027, 0, 1, 16, 5) / 1000, 'en')).toBe('12:05 am');
    expect(LANGS.map((l) => dayText('2027-01-01', l))).toEqual(['1 January 2027', '1 Januari 2027', '2027 年 1 月 1 日', '2027 ஜனவரி 1']);
  });
});

describe('the two roads', () => {
  it('which is quicker now, each way', () => {
    expect(roadsLine(SAMPLE.now, 'car', 'en')).toBe('To JB, both are about the same right now. To Singapore, the Causeway is 13 minutes quicker.');
    expect(roadsLine(SAMPLE.now, 'car', 'ms')).toBe('Ke JB, kedua-duanya hampir sama sekarang. Ke Singapura, Tambak lebih cepat 13 minit.');
    expect(roadsLine(SAMPLE.now, 'car', 'zh')).toBe('现在去新山，两边差不多。回新加坡，走长堤快 13 分钟。');
    expect(roadsLine(SAMPLE.now, 'car', 'ta')).toBe('இப்போது JB-க்கு இரண்டும் ஏறக்குறைய ஒன்றே. சிங்கப்பூருக்கு காஸ்வே 13 நிமிடங்கள் வேகமானது.');
  });
  it('one direction, when the other has no figure; nothing when neither has', () => {
    const now = { ...SAMPLE.now, causeway_sg_to_jb: {} };
    expect(roadsLine(now, 'car', 'en')).toBe('To Singapore, the Causeway is 13 minutes quicker.');
    expect(roadsLine(SAMPLE.now, 'walk', 'en')).toBeNull();
  });
  it('a pair at a busy hour', () => {
    expect([pairLine(67, 92, 'en'), pairLine(120, 120, 'en'), pairLine(90, 70, 'en')]).toEqual(['Tuas 25 min quicker', 'About the same', 'Woodlands 20 min quicker']);
  });
});

describe('the answer in two sentences', () => {
  it('drive and motorbike', () => {
    expect(leadLines(f(WORK_JB), 'causeway', null, 'en')).toEqual(['Over the Causeway before 7 am, it usually takes about 20 to 25 minutes, and about 90 minutes at the busiest hour.', 'On working days the slow hours to JB are 9 am to 1 pm and 5 to 11 pm.']);
    expect(leadLines(f(MOTO_WORK_JB, 50), 'causeway', null, 'en')[0]).toBe('Over the Causeway before 8 am, it usually takes about 15 to 20 minutes, and about 65 minutes at the busiest hour.');
    expect(leadLines(f(WORK_JB), 'second_link', 'car', 'en')[0]).toBe('By car over the Second Link before 7 am, it usually takes about 20 to 25 minutes, and about 90 minutes at the busiest hour.');
  });
  it('the hours come before the minutes: "40 minutes before 8 am" could be read as 7:20', () => {
    const bus: Hours = [null, null, null, null, null, 31, 29, 33, 50, 77, 96, 79, 53, 41, 37, 39, 47, 64, 75, 109, 91, 77, 86, 58]; // the first real figures, 1 January 2027
    expect(leadLines(f(bus), 'causeway', null, 'en')[0]).toBe('Over the Causeway from 5 to 8 am, it usually takes about 30 to 35 minutes, and about 110 minutes at the busiest hour.');
    expect(leadLines(f(bus), 'causeway', null, 'ms')[0]).toBe('Melalui Tambak dari 5 hingga 8 pagi, biasanya kira-kira 30 hingga 35 minit, dan kira-kira 110 minit pada waktu paling sesak.');
    const noon = flat(50).map((v, h) => (h >= 12 && h < 15 ? 20 : v)), late = flat(50).map((v, h) => (h > 21 || h < 4 ? 20 : v));
    expect(leadLines(f(noon), 'causeway', null, 'en')[0]).toContain('Causeway from noon to 3 pm, it');
    expect(leadLines(f(noon), 'causeway', null, 'ms')[0]).toContain('Tambak dari tengah hari hingga 3 petang, biasanya');
    expect(leadLines(f(late), 'causeway', null, 'en')[0]).toContain('Causeway from 10 pm to 4 am, it');
  });
  it('still true when one hour is slow, all are, or none differ', () => {
    expect(leadLines(f(MOTO_OFF_JB, 50), 'causeway', null, 'en')[1]).toBe('On working days it is slowest to JB around 9 am.');
    expect(leadLines(f(flat(70)), 'causeway', null, 'en')).toEqual(['Over the Causeway it usually takes about 70 minutes at any hour.', 'On working days it is slow to JB all day.']);
    expect(leadLines(f(flat(22)), 'causeway', null, 'en')[0]).toBe('Over the Causeway it usually takes about 20 minutes at any hour.');
  });
  it('in every language, with the same numbers', () => {
    for (const l of LANGS) expect(leadLines(f(WORK_JB), 'causeway', null, l).join(' ').match(/\d+/g)).toEqual(['7', '20', '25', '90', '9', '1', '5', '11']);
  });
});
