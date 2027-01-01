// Draws one guide page (v2.1.0): a plain page with no script, for people who search and for the search engines and AI assistants that
// read for them. The Worker calls it on each visit with the hourly figures, or with null when there are none to trust.
// Colours are Strait's (looks/strait.css), day and night.
import { CROSS, srcUrl, type Group } from '../lib/cross';
import { schoolOnly } from '../lib/daykind';
import { DIAL_ARCS, DIAL_NEEDLE } from '../lib/dial';
import { DICTS, type Lang } from '../lib/i18n';
import { HOW_PATH } from '../lib/pages';
import { factsOf, limitOf, type Facts, type Guides, type Hours, type Kind, type Trip, type Way } from './figures';
import { GUIDE_LANGS, GUIDES, guidePath, type GuideId } from './pages';
import { clockText, dayText, hourCell, hourText, leadLines, pairLine, quickLine, roadsLine, slowLine, TOWN, type Road } from './say';
import { WORDS, type Common } from './words';

/** what each page is about; way null: all of them (its charts are by car) */
const ABOUT: Record<GuideId, { way: Way | null; roads: Road[] }> = {
  causeway: { way: null, roads: ['causeway'] }, 'second-link': { way: null, roads: ['second_link'] }, drive: { way: 'car', roads: ['second_link', 'causeway'] },
  motorbike: { way: 'moto', roads: ['second_link', 'causeway'] }, walk: { way: 'walk', roads: ['causeway'] }, bus: { way: 'bus', roads: ['second_link', 'causeway'] },
  'best-time': { way: null, roads: ['causeway', 'second_link'] },
};
const KINDS: Kind[] = ['work', 'off'];
const LANGS: Lang[] = ['en', 'ms', 'zh', 'ta'];
/** the app, with a mark that says the visit came from a guide page (lib/hello.ts) */
const APP = '/?s=guide';
const MAX_AGE = 3 * 3600_000;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
/** Text for the page: escaped, and a number stays with its unit ("8 am", "50 min") at the end of a line. */
const say = (s: string) => esc(s
  .replace(/(\d) (am|pm|pagi|petang|malam|mlm|tgh|min|minutes?|minit|km|点|分钟|年|月|日|January|February|March|April|May|June|July|August|September|October|November|December|நிமிடங்கள்|நிமி|மணி|முதல்)/g, '$1\u00a0$2')
  .replace(/(\d) (to|hingga|至|到) (\d)/g, '$1\u00a0$2\u00a0$3')
  .replace(/(காலை|மதியம்|மாலை|இரவு|அதிகாலை|பகல்) (\d)/g, '$1\u00a0$2')
  .replace(/-(?=[\u0b80-\u0bff])/g, '-\u2060'));

const INK = ['#1f8a5b', '#5f8f25', '#a87d00', '#c25a0c', '#c42b2b'];
/** tools/brand/logo.mjs wordmark(), from the app's copy of its shapes; a test keeps the two the same */
export const WORDMARK = '<b aria-label="crosslah!"><span aria-hidden="true">cr<svg class="lg-o" viewBox="11 17 42 33" aria-hidden="true">'
  + `<circle class="o-1" cx="15.09" cy="46.16" r="4" fill="${INK[0]}"/>${DIAL_ARCS.map((d, i) => `<path class="o-${i + 1}" d="${d}" fill="none" stroke="${INK[i]}" stroke-width="8"/>`).join('')}`
  + `<circle class="o-5" cx="48.91" cy="46.16" r="4" fill="${INK[4]}"/><path d="${DIAL_NEEDLE}" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>`
  + '<circle cx="32" cy="40" r="4.6" fill="currentColor"/></svg>sslah!</span></b>';

const face = (family: string, weight: number, file: string) => `@font-face{font-family:'${family}';font-weight:${weight};font-display:swap;src:url(/fonts/${file}) format('woff2')}`;
/** also the page for a wrong address (build/front.ts) */
export const CSS = `${[400, 600, 700].map((w) => face('Instrument Sans', w, `instrument-sans-${w}.woff2`)).join('')}${face('Plus Jakarta Sans', 800, 'plus-jakarta-sans-800.woff2')}
:root{color-scheme:light dark;--bg:#f1f5f0;--surface:#fff;--ink:#0b3540;--ink-2:#41636c;--line:#c9d5cf;--accent:#0b5a68;--accent-ink:#fff;--sea:#bfdfe4;--wave:#8fbfc9;--tree:#dbe5d8;--house:#bccdb9;--road:#55707a;--slow:#0b3540;--quick:#5c9ba9;--band:#0b3540;--dark:#0b3540;--pin:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#0f2a33;--surface:#163640;--ink:#e7f3f4;--ink-2:#a3c0c6;--line:#28505a;--accent:#8ad4df;--accent-ink:#06222a;--sea:#06161c;--wave:#1b4450;--tree:#173a43;--house:#1d434d;--road:#3a5d68;--slow:#8ad4df;--quick:#4d8a97;--band:#163640;--dark:#1f4651;--pin:#e7f3f4}
.o-1{stroke:#3fc489}circle.o-1{fill:#3fc489;stroke:none}.o-2{stroke:#9bd25a}.o-3{stroke:#f2c94c}.o-4{stroke:#ff9a4a}.o-5{stroke:#ff6b6b}circle.o-5{fill:#ff6b6b;stroke:none}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 'Instrument Sans',system-ui,-apple-system,'Segoe UI',Roboto,'PingFang SC','Hiragino Sans GB','Microsoft YaHei','Noto Sans SC','Noto Sans Tamil','Tamil Sangam MN','Nirmala UI','Latha',sans-serif}
a{color:var(--accent)}
a:focus-visible,summary:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:6px}
h1,h2,h3,p,ul,figure{margin:0}
h1{font-size:clamp(34px,5vw,58px);line-height:1.06;letter-spacing:-.03em;word-break:keep-all;overflow-wrap:break-word;text-wrap:balance}
h2{font-size:clamp(27px,3.2vw,38px);line-height:1.12;letter-spacing:-.02em;text-wrap:balance}
h3{font-size:18px;line-height:1.35}
.in{max-width:1160px;margin:0 auto;padding:0 20px}
.sec{padding-top:clamp(36px,5vw,64px)}
.soft{color:var(--ink-2)}
.small{font-size:15px}
header.in{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 20px;padding-top:12px;padding-bottom:12px}
.home{display:inline-flex;align-items:center;min-height:44px;color:var(--ink);text-decoration:none}
.home b{font:800 25px/1 'Plus Jakarta Sans',system-ui,sans-serif;letter-spacing:-.03em;white-space:nowrap}
.lg-o{width:.86em;height:.68em;margin:0 .02em;vertical-align:-.02em}
.langs{display:flex;flex-wrap:wrap}
.langs :is(a,span){display:inline-flex;align-items:center;min-height:44px;padding:0 13px;border-radius:22px;color:var(--ink);font-size:15px;font-weight:600;text-decoration:none}
.langs [aria-current]{background:var(--ink);color:var(--bg)}
.hero{display:grid;grid-template-columns:1fr 1fr}
.txt{display:flex;flex-direction:column;justify-content:center;gap:20px;width:100%;max-width:580px;justify-self:end;padding:clamp(20px,5vw,64px) 20px}
.hero.plain{display:block;padding-bottom:28px}
.plain .txt{display:flex;max-width:1160px;padding-bottom:0}
.lead{font-size:clamp(18px,1.7vw,20px);max-width:32em;text-wrap:pretty}
.go{display:flex;flex-wrap:wrap;align-items:center;gap:12px 18px}
.btn{display:inline-flex;align-items:center;min-height:52px;padding:0 24px;border-radius:26px;background:var(--accent);color:var(--accent-ink);font-weight:600;text-decoration:none}
.map{position:relative;height:520px;background:var(--sea);overflow:hidden}
.map>svg{position:absolute;inset:0;width:100%;height:100%}
.bank{fill:var(--tree)}.house{fill:var(--house)}.waves{fill:none;stroke:var(--wave);stroke-width:3}
.shore{position:absolute;left:0;right:0;text-align:center;font-weight:700;font-size:18px}
.one .shore{left:20px;right:auto}
.road{position:absolute;top:0;bottom:0;width:156px;margin-left:-78px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px}
.road svg{position:absolute;top:50%;left:54px;width:48px;height:520px;margin-top:-260px}
.pin{position:relative;width:148px;padding:8px 12px 10px;border-radius:16px;background:var(--pin);color:#0b3540;text-align:center;line-height:1.2;box-shadow:0 2px 8px rgba(6,34,42,.18)}
.pin span{display:block;font-size:14px;font-weight:600;color:#41636c}
.pin b{font-size:36px;letter-spacing:-.03em}.pin i{font-style:normal;font-weight:600}
.pin.back{background:var(--dark);color:#fff}.pin.back span{color:#cfe4e7}
.nm{position:relative;max-width:148px;padding:4px 12px;border-radius:14px;background:var(--sea);font-size:16px;line-height:1.25;font-weight:600;text-align:center}
.nm span{display:block;font-size:14px;font-weight:500}
.now{grid-column:1/-1;width:100%;padding-top:16px}
.now strong{display:block;font-size:19px;line-height:1.45;font-weight:600}
.ways{width:100%;max-width:560px;margin:14px 0 4px;border-collapse:collapse;font-variant-numeric:tabular-nums}
.ways :is(th,td){padding:9px 8px 9px 0;border-top:1px solid var(--line);text-align:left;font-weight:600}
.ways thead th{border:0;font-size:15px;color:var(--ink-2)}
.ways b{font-size:22px;letter-spacing:-.02em}
.best{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 40px;list-style:none}
.best li{padding:13px 0;border-top:1px solid var(--line)}
.best b{display:block;font-size:19px;line-height:1.35}
.charts{display:flex;flex-wrap:wrap;gap:20px;margin-top:26px}
h3.part{margin-top:30px;font-size:22px}h3.part+.charts{margin-top:14px}
figure{flex:1 1 max(300px,45%);min-width:0;display:flex;flex-direction:column;padding:20px 18px 16px;border-radius:22px;background:var(--surface)}
figcaption{line-height:1.4}
figcaption b{display:block;font-size:19px}
figcaption span{display:block;font-size:15px;margin-bottom:12px;color:var(--ink-2)}
.bars{display:flex;align-items:flex-end;gap:2px;position:relative;height:150px;flex:none;margin-top:auto;border-bottom:1px solid var(--ink)}
.b{flex:1 1 0;min-width:0;position:relative;border-radius:3px 3px 0 0;background:var(--quick)}
.b.d{background:var(--slow)}
.b b{position:absolute;bottom:100%;left:50%;transform:translateX(-50%);font-size:14px;white-space:nowrap}
.b b.l{left:0;transform:none}.b b.r{left:auto;right:0;transform:none}
.line{position:absolute;left:0;right:0;border-top:1px dashed var(--ink-2);font-size:13px;line-height:1.2;color:var(--ink-2)}
.line span{position:absolute;left:0;bottom:2px}
.axis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));font-size:13px;color:var(--ink-2)}
summary{display:inline-flex;align-items:center;min-height:44px;font-weight:600;color:var(--accent);text-decoration:underline;cursor:pointer}
summary::-webkit-details-marker{display:none}
.hrs{width:100%;max-width:760px;margin:8px 0 14px;border-collapse:collapse;table-layout:fixed;font-size:15px;font-variant-numeric:tabular-nums}
.hrs caption{text-align:left;font-weight:700;padding:6px 0}
.hrs :is(th,td){padding:7px 6px;text-align:left;font-weight:500;border-top:1px solid var(--line)}
.hrs thead th{border:0;font-weight:600;line-height:1.3;vertical-align:bottom}
.hrs tr:first-child th:first-child{width:24%}
.hrs td{font-weight:400}.hrs td.d{font-weight:700}
.band{margin-top:clamp(40px,5vw,72px);background:var(--band);color:#fff}
.band .in{display:flex;flex-wrap:wrap;gap:28px 56px;padding-top:clamp(36px,5vw,64px);padding-bottom:clamp(36px,5vw,64px)}
.band .in>*{flex:1 1 300px;min-width:0}
.band .pairs{flex:1.3 1 340px;display:flex;flex-direction:column;gap:20px}
.band .say{margin-top:12px;color:#d6e8ea;max-width:32em}
.pair h3{font-size:15px}
.pair h3 span{display:block;font-size:17px}
.two{display:grid;grid-template-columns:96px minmax(0,1fr);gap:4px 10px;align-items:center;margin-top:6px;font-size:15px;line-height:1.3}
.two>span:nth-child(odd){color:#d6e8ea}
.two>span:nth-child(even){display:flex;align-items:center;gap:8px;white-space:nowrap}
.two i{height:20px;border-radius:0 4px 4px 0;background:#8ad4df}.two .t i{background:#f3e3b3}
.cols{display:flex;flex-wrap:wrap;gap:36px 56px}
.cols>*{flex:1 1 320px;min-width:0}
.list{padding:0;list-style:none}
.list li,.qa h3{border-top:1px solid var(--line)}
.list li{padding:13px 0}
.list a{font-weight:600;white-space:nowrap}
.cols h2{margin-bottom:14px}
.cols h3{margin:18px 0 8px}
.qa h3{margin:0;padding-top:13px}
.qa p{margin:4px 0 16px}
.care{margin-top:22px;padding:18px 20px;border-radius:22px;background:var(--surface)}
.care h3{margin:0 0 6px}.care h3:not(:first-child){margin-top:16px}
.care ul{padding-left:20px}
footer{margin-top:clamp(40px,5vw,72px);background:var(--tree);padding:30px 0 36px}
footer nav{display:flex;flex-wrap:wrap;align-items:center;gap:0 22px}
footer nav a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
footer p{margin-top:12px;font-size:14px;max-width:62em}
:lang(zh) :is(h1,h2,h3,b),:lang(ta) :is(h1,h2,h3,b){letter-spacing:0}
.home b[aria-label]{letter-spacing:-.03em}
:lang(ta) body{line-height:1.65}
:lang(ta) h1{font-size:clamp(28px,3.7vw,44px);line-height:1.3}
:lang(ta) h2{font-size:clamp(23px,2.6vw,31px);line-height:1.35}
:lang(ta) .hrs{font-size:14px}
:lang(ta) .two{grid-template-columns:112px minmax(0,1fr)}
:lang(ta) .nm{min-height:70px;display:flex;flex-direction:column;justify-content:center}
@media (max-width:719px){
.hero{display:flex;flex-direction:column}
.hero .txt{display:contents}
.hero h1{order:1;margin:10px 20px 20px}
.hero .map{order:2;height:400px}
.hero .now{order:3}
.hero .lead{order:4;margin:18px 20px 20px}
.hero .go{order:5;margin:0 20px}
.hero.plain{padding-bottom:20px}
.hero.plain .txt{display:flex;gap:18px;padding-top:10px}
.hero.plain :is(h1,.lead,.go){margin:0}
.waves{display:none}
.best{grid-template-columns:1fr}
.hrs th{font-size:13px;padding:6px 3px;overflow-wrap:break-word;hyphens:auto}
.hrs td{padding:7px 3px}
.hrs tr:first-child th:first-child{width:25%}
}
@media (max-width:339px){.road{width:140px;margin-left:-70px}.road svg{left:46px}.pin,.nm{width:136px}}
@media print{.btn,summary,.langs{display:none}}`.replace(/\n/g, '');

const trip = (r: Road, dir: 'sg_to_jb' | 'jb_to_sg'): Trip => `${r}_${dir}`;
const DIRS = ['sg_to_jb', 'jb_to_sg'] as const;

// ---- the road picture ----
const dashes = (x: number, n: number) => Array.from({ length: n }, (_, i) => `M${x} ${Math.round(92 + (i * 340) / n)}v9`).join('');
/** more cars on the road the longer it takes */
const cars = (m: number | undefined) => (m === undefined ? 5 : Math.min(18, Math.max(4, Math.round(m / 4.8))));
/** `way` null: the page is about every way, so the picture says that its minutes are by car */
function picture(c: Common, lang: Lang, roads: Road[], now: Guides['now'] | null, w: Way | null): string {
  const way = w ?? 'car';
  const one = (r: Road, left: string) => {
    const jb = now?.[trip(r, 'sg_to_jb')]?.[way], sg = now?.[trip(r, 'jb_to_sg')]?.[way];
    const pin = (m: number | undefined, label: string, cls: string) => (m === undefined ? '' : `<p class="pin${cls}"><span>${say(label)}</span><b>${m}</b> <i>${esc(c.min)}</i></p>`);
    return `<div class="road" style="left:${left}"><svg viewBox="0 0 48 520" aria-hidden="true"><path d="M0 60H48V460H0Z" fill="var(--road)"/><path d="M24 66V456" stroke="#fff" stroke-width="2" stroke-dasharray="10 11" opacity=".7"/>`
      + `<path d="${dashes(12, cars(jb))}" stroke="#fff" stroke-width="9"/><path d="${dashes(36, cars(sg))}" stroke="#f3e3b3" stroke-width="9"/></svg>`
      + `${pin(jb, c.toJb, '')}<p class="nm">${say(c.road[r])}<span>${esc(TOWN[r][lang])}</span>${!w && (jb ?? sg) !== undefined ? `<span>${say(c.way.car)}</span>` : ''}</p>${pin(sg, c.toSg, ' back')}</div>`;
  };
  return `<div class="map${roads.length === 1 ? ' one' : ''}"><svg viewBox="0 0 640 520" preserveAspectRatio="none" aria-hidden="true">`
    + '<path class="waves" d="M60 190q16 -9 32 0t32 0M500 236q16 -9 32 0t32 0M284 176q16 -9 32 0t32 0M36 330q16 -9 32 0t32 0M296 350q16 -9 32 0t32 0M530 352q16 -9 32 0t32 0"/>'
    + '<path class="bank" d="M0 0H640V96C560 122 500 84 420 98C340 112 280 88 190 104C120 116 60 92 0 108ZM0 520H640V420C570 398 510 436 430 422C350 408 270 438 190 420C120 404 60 430 0 412Z"/>'
    + '<path class="house" d="M20 88V60h28v28zM56 88V42h18v46zM560 86V50h24v36zM592 86V64h28v22zM24 498V458h26v40zM58 498V470h24v28zM560 498V448h20v50zM588 498V464h30v34z"/></svg>'
    + `<p class="shore" style="top:12px">${esc(c.jb)}</p>${roads.length === 1 ? one(roads[0], '50%') : one('second_link', '27%') + one('causeway', '73%')}<p class="shore" style="bottom:12px">${esc(c.sg)}</p></div>`;
}

/** every way over one road, both ways */
function waysTable(c: Common, r: Road, now: Guides['now']): string {
  const cell = (m: number | undefined) => `<td>${m === undefined ? '–' : `<b>${m}</b> ${esc(c.min)}`}</td>`;
  const rows = (['car', 'moto', 'bus', 'walk'] as Way[]).map((w) => [w, ...DIRS.map((d) => now[trip(r, d)]?.[w])] as const).filter(([, a, b]) => a !== undefined || b !== undefined);
  return rows.length ? `<table class="ways"><caption hidden>${say(c.waysH)}</caption><thead><tr><th scope="col"></th><th scope="col">${say(c.toJb)}</th><th scope="col">${say(c.toSg)}</th></tr></thead><tbody>${
    rows.map(([w, a, b]) => `<tr><th scope="row">${say(c.way[w])}</th>${cell(a)}${cell(b)}</tr>`).join('')}</tbody></table>` : '';
}

// ---- the hours ----
type Chart = { trip: Trip; road: Road; dir: (typeof DIRS)[number]; kind: Kind; hours: Hours; facts: Facts | null; title: string };
function chartsOf(c: Common, g: Guides, way: Way, r: Road): Chart[] {
  return DIRS.flatMap((dir) => KINDS.flatMap((kind) => {
    const hours = g.usual[trip(r, dir)]?.[way]?.[kind];
    return hours ? [{ trip: trip(r, dir), road: r, dir, kind, hours, facts: factsOf(hours, limitOf(way)), title: `${(dir === 'sg_to_jb' ? c.toJbFrom : c.toSgFrom)[r]}, ${c.kind[kind]}` }] : [];
  }));
}
const comma = (s: string, lang: Lang) => (lang === 'zh' ? s.replace(/, /g, '，') : s);
const lines = (f: Facts, lang: Lang) => [slowLine(f, lang), quickLine(f, lang)].filter(Boolean).join(lang === 'zh' ? '' : ' ');

function figure(c: Common, lang: Lang, x: Chart, limit: number, top: number): string {
  const head = (s: string) => `<figure><figcaption><b>${say(comma(x.title, lang))}</b><span>${say(s)}</span></figcaption>`;
  if (!x.facts) return `${head(c.noDays)}</figure>`;
  const said = lines(x.facts, lang), h = (m: number) => `${((m / top) * 82).toFixed(1)}%`, peak = x.facts.peak;
  const bars = x.hours.map((m, i) => (m === null ? '<span class="b" style="height:0"></span>'
    : `<span class="b${m >= limit ? ' d' : ''}" style="height:${h(m)}">${i === peak ? `<b${i < 3 ? ' class="l"' : i > 20 ? ' class="r"' : ''}>${m} ${esc(c.min)}</b>` : ''}</span>`)).join('');
  return `${head(said)}<div class="bars" role="img" aria-label="${say(comma(x.title, lang))}. ${say(said)}"><span class="line" style="bottom:${h(limit)}"><span>${say(c.limit(limit))}</span></span>${bars}</div>`
    + `<div class="axis" aria-hidden="true">${[0, 6, 12, 18].map((n) => `<span>${say(hourCell(n, lang))}</span>`).join('')}</div></figure>`;
}

function hourTable(c: Common, lang: Lang, g: Guides, way: Way, r: Road, caption: string): string {
  const cols = DIRS.flatMap((d) => KINDS.map((k) => g.usual[trip(r, d)]?.[way]?.[k] ?? null)), limit = limitOf(way);
  const two = DIRS.map((d) => `<th scope="colgroup" colspan="2">${say(d === 'sg_to_jb' ? c.toJb : c.toSg)}</th>`).join(''), kinds = [...KINDS, ...KINDS].map((k) => `<th scope="col">${say(c.kindShort[k])}</th>`).join('');
  const rows = Array.from({ length: 24 }, (_, h) => `<tr><th scope="row">${say(hourCell(h, lang))}</th>${cols.map((x) => { const m = x?.[h] ?? null; return m === null ? '<td>–</td>' : `<td${m >= limit ? ' class="d"' : ''}>${m}</td>`; }).join('')}</tr>`).join('');
  return `<table class="hrs">${caption ? `<caption>${say(caption)}</caption>` : ''}<thead><tr><th scope="col" rowspan="2">${say(c.hour)}</th>${two}</tr><tr>${kinds}</tr></thead><tbody>${rows}</tbody></table>`;
}

/** both roads at the hour when the Causeway is busiest, for each of its charts */
function pairs(c: Common, lang: Lang, g: Guides, way: Way, charts: Chart[]): string {
  const order = [['sg_to_jb', 'work'], ['sg_to_jb', 'off'], ['jb_to_sg', 'off'], ['jb_to_sg', 'work']];
  const found = order.flatMap(([dir, kind]) => {
    const x = charts.find((y) => y.dir === dir && y.kind === kind), f = x?.facts;
    const s = f ? g.usual[trip('second_link', x.dir)]?.[way]?.[x.kind][f.peak] ?? null : null;
    return f && s !== null ? [{ h: comma(`${x.dir === 'sg_to_jb' ? c.toJb : c.toSg}, ${c.kindOne[x.kind]}, ${hourText(f.peak, lang)}`, lang), w: f.peakMin, s }] : [];
  });
  const top = Math.max(1, ...found.flatMap((p) => [p.w, p.s]));
  const bar = (m: number) => `<i style="width:${((m / top) * 70).toFixed(1)}%"></i><b>${m} ${esc(c.min)}</b>`;
  return found.map((p) => `<div class="pair"><h3>${say(p.h)}<span>${say(pairLine(p.s, p.w, lang))}</span></h3><div class="two"><span>${esc(TOWN.causeway[lang])}</span><span>${bar(p.w)}</span><span>${esc(TOWN.second_link[lang])}</span><span class="t">${bar(p.s)}</span></div></div>`).join('');
}

// ---- the page ----
function ruleList(groups: Group[], source: string, heads: boolean): string {
  return groups.map((g) => `${heads ? `<h3>${say(g.h)}</h3>` : ''}<ul class="list">${g.rules.map((r) => `<li>${say(r.text)}${r.src ? ` <a href="${esc(srcUrl(r.src))}">${say(source)}</a>` : ''}</li>`).join('')}</ul>`).join('');
}

export function guidePage(o: { id: GuideId; lang: Lang; guides: Guides | null; now: number; site: string; langs?: Lang[] }): string {
  const { id, lang, guides: g } = o, site = o.site.replace(/\/$/, ''), on = o.langs ?? GUIDE_LANGS;
  const c = WORDS[lang].common, w = WORDS[lang].pages[id], d = DICTS[lang], x = CROSS[lang];
  const { way, roads } = ABOUT[id], chartWay: Way = way ?? 'car', best = id === 'best-time', url = site + guidePath(id, lang);
  const age = g ? o.now - g.at * 1000 : NaN, now = g && age >= 0 && age <= MAX_AGE && roads.some((r) => DIRS.some((dir) => g.now[trip(r, dir)]?.[chartWay] !== undefined)) ? g.now : null;
  const main: Road = roads.includes('causeway') ? 'causeway' : 'second_link';
  const charts = g ? (best ? roads : [main]).map((r) => chartsOf(c, g, chartWay, r)).filter((a) => a.length) : [];
  const first = charts[0]?.find((y) => y.road === main && y.dir === 'sg_to_jb' && y.kind === 'work')?.facts ?? null;
  const lead = first ? leadLines(first, main, way ? null : 'car', lang) : [c.lead0];
  const join = lang === 'zh' ? '' : ' ';
  const desc = way && first ? `${lead[0]}${join}${c.tail}` : w.desc, title = `${w.title} | crosslah!`;
  const limit = limitOf(chartWay), top = Math.max(limit * 1.3, ...charts.flat().flatMap((y) => y.hours.map((m) => m ?? 0)));
  const button = `<a class="btn" href="${APP}">${say(c.open)}</a>`;
  const shown = [...new Set([...LANGS.filter((l) => on.includes(l) || l === lang)])];

  const nowPart = best ? '' : `<div class="now in">${now
    ? [way && roads.length > 1 ? roadsLine(now, chartWay, lang) : null].map((s) => (s ? `<strong>${say(s)}</strong>` : '')).join('') + (way ? '' : waysTable(c, main, now)) + `<p class="small soft">${say(c.asOf(way, clockText(g!.at, lang), dayText(new Date((g!.at + 8 * 3600) * 1000).toISOString().slice(0, 10), lang)))}</p>`
    : `<strong>${say(c.openNow)}</strong>`}</div>`;
  const answers = best && charts[0] ? `<ul class="best in">${charts[0].filter((y) => y.facts).map((y) => `<li><span class="soft">${say(comma(y.title, lang))}</span><b>${say(quickLine(y.facts!, lang))}</b>${say(slowLine(y.facts!, lang))}</li>`).join('')}</ul>` : '';
  const hero = `<section class="hero${best ? ' plain' : ''}"><div class="txt${best ? ' in' : ''}"><h1>${say(w.h1)}</h1><p class="lead">${say(lead.join(join))}</p><div class="go">${button}<span class="small soft">${say(c.free)}</span></div></div>${
    best ? '' : picture(c, lang, roads, now, way)}${nowPart}</section>${answers}`;

  const said = g && charts.length ? `<p class="small soft" style="margin-top:14px;max-width:46em">${say([c.records(dayText(g.from, lang), dayText(g.to, lang), g.days.work, g.days.off), ...(schoolOnly(g.from, g.to) ? [c.school] : [])].join(join))}</p>` : '';
  const hours = g && charts.length ? `<section class="in sec"><h2>${say(w.hoursH)}</h2><p class="soft" style="margin-top:8px;max-width:42em">${say(c.hoursP(chartWay, best ? null : main, limit))}</p>${
    charts.map((a) => `${best ? `<h3 class="part">${say(c.road[a[0].road])}</h3>` : ''}<div class="charts">${a.map((y) => figure(c, lang, y, limit, top)).join('')}</div>`).join('')}<details style="margin-top:16px"><summary>${say(c.every)}</summary>${
    charts.map((a) => hourTable(c, lang, g, chartWay, a[0].road, best ? c.road[a[0].road] : '')).join('')}</details>${said}</section>` : '';
  const two = g && w.vsH && charts[0] ? pairs(c, lang, g, chartWay, charts[0]) : '';
  const band = two ? `<section class="band"><div class="in"><div><h2>${say(w.vsH!)}</h2><p class="say">${say(c.vsP)}</p></div><div class="pairs">${two}</div></div></section>` : '';

  const walk = id === 'walk';
  const about = w.about ? `<section class="in sec"><h2>${say(w.about.h)}</h2>${[...w.about.p, ...(walk ? [d.walkHow, d.walkNote] : [])].map((p) => `<p style="margin-top:10px;max-width:46em">${say(p)}</p>`).join('')}${
    walk ? `<div class="care"><h3>${say(d.walkCautionH)}</h3><p>${say(d.walkCaution)}</p><h3>${say(d.walkTipsH)}</h3><ul>${d.walkTips.map((s) => `<li>${say(s)}</li>`).join('')}</ul></div>` : ''}</section>` : '';
  const drives = id === 'drive' || id === 'motorbike', lists = drives || id === 'bus' || walk;
  const rules = lists
    ? `${ruleList(drives ? x.toJb : [x.toJb[0]], x.source, drives)}<details><summary>${say(c.backH)}</summary>${ruleList(drives ? x.toSg : [x.toSg[0]], x.source, drives)}</details><p class="small soft">${say(x.foot)}</p>`
    : `<p><a href="${APP}#/plan/cross">${say(c.goList)}</a></p>`;
  const qa = `<div class="qa"><h2>${say(w.qH)}</h2>${w.qs.map((q, i) => `<h3>${say(q.q)}</h3><p>${say(q.a)}${best && !i ? ` <a href="${APP}#/plan">${say(c.seePlan)}</a>` : ''}</p>`).join('')}${button}</div>`;
  const last = `<section class="in sec cols"><div><h2>${say(w.goH)}</h2>${rules}</div>${qa}</section>`;

  const alternate = on.length > 1 && on.includes(lang) ? [...on.map((l) => [l, guidePath(id, l)]), ['x-default', guidePath(id, 'en')]].map(([l, p]) => `<link rel="alternate" hreflang="${l}" href="${site}${p}" />`).join('\n') : '';
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}" />${on.includes(lang) ? '' : '\n<meta name="robots" content="noindex" />'}
<link rel="canonical" href="${url}" />${alternate ? `\n${alternate}` : ''}
<meta property="og:type" content="article" />
<meta property="og:site_name" content="crosslah!" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(w.desc)}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${site}/og.png" />
<meta name="theme-color" content="#f1f5f0" media="(prefers-color-scheme: light)" />
<meta name="theme-color" content="#0f2a33" media="(prefers-color-scheme: dark)" />
<link rel="icon" href="/icon.svg" type="image/svg+xml" />
<link rel="apple-touch-icon" href="/icon-180.png" />
<style>${CSS}</style>
</head>
<body>
<header class="in"><a class="home" href="${APP}" aria-label="${esc(c.home)}">${WORDMARK}</a>${shown.length > 1 ? `<nav class="langs">${shown.map((l) => (l === lang ? `<span lang="${l}" aria-current="true">${WORDS[l].common.langName}</span>` : `<a href="${guidePath(id, l)}" lang="${l}">${WORDS[l].common.langName}</a>`)).join('')}</nav>` : ''}</header>
<main>
${hero}
${walk ? about + hours : hours}
${band}
${walk ? '' : about}
${last}
</main>
<footer><div class="in"><nav aria-label="${esc(c.more)}"><b>${say(c.more)}</b>${GUIDES.filter((k) => k !== id).map((k) => `<a href="${guidePath(k, lang)}">${say(c.link[k])}</a>`).join('')}<a href="${HOW_PATH}">${say(c.how)}</a></nav>
<p>${say(d.notAffiliated)}</p></div></footer>
</body>
</html>
`;
}
