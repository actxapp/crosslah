// "Share as image": the board as a story card (lib/storycard.ts), shared through the phone's share sheet or saved.
// LTA data only (no TomTom), the same numbers as the logo gauge. The PNG is made ahead of the tap: Safari only
// opens the share sheet straight from a tap, so there is no time to draw then.
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store';
import type { Crossing, Direction } from '../lib/types';
import { liveNow, overall } from '../lib/gauge';
import { useAnswer, useDriveEstimate, type Answer } from './Home';
import { cardFits, type MadeCard, type StoryCell, type StoryInput } from '../lib/storycard';

const cell = (a: Answer): StoryCell => (a.m == null ? null : { m: a.m, lo: a.lo, hi: a.hi, level: a.level });

function save(f: File) {
  const u = URL.createObjectURL(f);
  const a = document.createElement('a');
  a.href = u; a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 10_000);
}

export default function StoryShare({ label }: { label: string }) {
  const { t, lang, theme, snapshot, now, dataDown } = useApp();
  // fixed order, twelve calls: direction × crossing × mode, all LTA-only (no TomTom, not this visitor's own board)
  const a = (c: Crossing, m: 'car' | 'moto' | 'bus', d: Direction) => useAnswer(c, m, null, false, d);
  const sc = { car: a('causeway', 'car', 'sg_to_jb'), moto: a('causeway', 'moto', 'sg_to_jb'), bus: a('causeway', 'bus', 'sg_to_jb') };
  const ss = { car: a('second_link', 'car', 'sg_to_jb'), moto: a('second_link', 'moto', 'sg_to_jb'), bus: a('second_link', 'bus', 'sg_to_jb') };
  const jc = { car: a('causeway', 'car', 'jb_to_sg'), moto: a('causeway', 'moto', 'jb_to_sg'), bus: a('causeway', 'bus', 'jb_to_sg') };
  const js = { car: a('second_link', 'car', 'jb_to_sg'), moto: a('second_link', 'moto', 'jb_to_sg'), bus: a('second_link', 'bus', 'jb_to_sg') };
  // the logo gauge, as in Brand.tsx
  const g = [
    useDriveEstimate('causeway', 'car', 'sg_to_jb'), useDriveEstimate('causeway', 'car', 'jb_to_sg'),
    useDriveEstimate('second_link', 'car', 'sg_to_jb'), useDriveEstimate('second_link', 'car', 'jb_to_sg'),
  ];
  const live = liveNow(snapshot?.generated_at, now, dataDown);
  const gauge = live ? overall(g.map((e) => (e.ready ? e.ratio : null))) : null;

  const minute = Math.floor(now / 60_000);
  const cells: StoryInput['cells'] = {
    sg_to_jb: { causeway: { car: cell(sc.car), moto: cell(sc.moto), bus: cell(sc.bus) }, second_link: { car: cell(ss.car), moto: cell(ss.moto), bus: cell(ss.bus) } },
    jb_to_sg: { causeway: { car: cell(jc.car), moto: cell(jc.moto), bus: cell(jc.bus) }, second_link: { car: cell(js.car), moto: cell(js.moto), bus: cell(js.bus) } },
  };
  // the painter loads on demand (it is not needed for the first screen); the effect runs when anything on the card changes
  const key = JSON.stringify([minute, gauge, cells]);

  // the PNG for the current model, theme and language, made ahead of the tap
  const png = useRef<MadeCard | null>(null);
  const card = useRef<typeof import('../lib/storycard') | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let gone = false;
    (async () => {
      const lib = (card.current ??= await import('../lib/storycard'));
      const model = lib.storyModel({ now: minute * 60_000, lang, gauge, cells }, t);
      if (!model) throw new Error('no model');
      const b = await lib.storyPng(model, theme, t);
      if (!gone) { png.current = { file: new File([b], model.file, { type: 'image/png' }), lang, theme }; setReady(true); }
    })().catch(() => { if (!gone) { png.current = null; setReady(false); } });
    return () => { gone = true; };
    // key stands for minute, gauge and cells
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, lang, theme, t]);

  const go = async () => {
    const p = png.current;
    if (!p || !cardFits(p, lang, theme) || busy) return;
    setBusy(true);
    try {
      await card.current!.shareOrSave(p.file, { nav: navigator, save });
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" className="comm-story" onClick={go} disabled={!ready || !cardFits(png.current, lang, theme) || busy}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="3" /><path d="M8 16l3-3 2 2 3-4" /></svg>
      {label}
    </button>
  );
}
