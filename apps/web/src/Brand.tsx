// Header logo with a live needle: it points at the overall car traffic right now (both crossings, both ways).
// Shapes are the ones tools/brand/logo.mjs generates for icon.svg and the splash; keep them in step.
import { useEffect, useState } from 'react';
import { useApp } from './lib/store';
import type { Crossing, Direction } from './lib/types';
import { gaugeAngle, liveNow, overall } from './lib/gauge';
import { useDriveEstimate } from './views/Home';
import { DIAL_ARCS, DIAL_COLORS, DIAL_NEEDLE as NEEDLE } from './lib/dial';

const TRIPS: [Crossing, Direction][] = [['causeway', 'sg_to_jb'], ['causeway', 'jb_to_sg'], ['second_link', 'sg_to_jb'], ['second_link', 'jb_to_sg']];

function Needle({ deg, ink, hub }: { deg: number; ink: string; hub?: string }) {
  return (
    <g className="lg-needle" style={{ transform: `rotate(${deg}deg)` }}>
      <path d={NEEDLE} fill={ink} stroke={ink} strokeWidth="1.4" strokeLinejoin="round" />
      <circle cx="32" cy="40" r="4.6" fill={ink} />
      {hub ? <circle cx="32" cy="40" r="1.7" fill={hub} /> : null}
    </g>
  );
}

export default function Brand({ home }: { home: boolean }) {
  const { t, snapshot, now: clock, dataDown } = useApp();
  // fixed order, four calls: one per crossing and direction
  const ests = [
    useDriveEstimate(TRIPS[0][0], 'car', TRIPS[0][1]),
    useDriveEstimate(TRIPS[1][0], 'car', TRIPS[1][1]),
    useDriveEstimate(TRIPS[2][0], 'car', TRIPS[2][1]),
    useDriveEstimate(TRIPS[3][0], 'car', TRIPS[3][1]),
  ];
  // without live data the ratio is only the usual week, so the needle rests and the label says it is waiting
  const live = liveNow(snapshot?.generated_at, clock, dataDown);
  const now = live ? overall(ests.map((e) => (e.ready ? e.ratio : null))) : null;
  const deg = now ? gaugeAngle(now.ratio) : 0;
  let worst = -1;
  if (now) ests.forEach((e, i) => { if (e.ready && (worst < 0 || e.ratio > ests[worst].ratio)) worst = i; });
  const label = now ? t.overallNow(t.level[now.level]) : t.overallWait;

  // the Now button's ring wears the same colour as the needle (one of five); none without live data
  const level = now?.level ?? 0;
  useEffect(() => {
    const el = document.documentElement;
    if (level) el.dataset.traffic = String(level); else delete el.dataset.traffic;
    return () => { delete el.dataset.traffic; };
  }, [level]);

  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => setOpen(false), 8000);
    return () => clearTimeout(id);
  }, [open]);

  return (
    <div className="brand-wrap">
      <a
        href="#/"
        className={`brand${now ? '' : ' idle'}`}
        aria-label={`${t.appName}. ${label}`}
        title={label}
        onClick={(e) => { if (home && now) { e.preventDefault(); setOpen(!open); } }}
      >
        <svg className="brand-mark" viewBox="0 0 64 64" width="28" height="28" aria-hidden="true">
          <rect width="64" height="64" rx="15" fill="#1f5fbf" />
          <path d="M8 52h48" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.55" />
          <circle cx="15" cy="52" r="3.6" fill="#f2b705" /><circle cx="49" cy="52" r="3.6" fill="#f2b705" />
          <circle cx="15.09" cy="46.16" r="3.25" fill="#3fc489" />
          {DIAL_ARCS.map((d, i) => <path key={d} d={d} fill="none" stroke={DIAL_COLORS[i]} strokeWidth="6.5" />)}
          <circle cx="48.91" cy="46.16" r="3.25" fill="#ff6b6b" />
          <Needle deg={deg} ink="#fff" hub="#1f5fbf" />
        </svg>
        <span className="wordmark" aria-hidden="true">
          cr
          <svg className="lg-o" viewBox="11 17 42 33">
            <circle className="o-1" cx="15.09" cy="46.16" r="4" />
            {DIAL_ARCS.map((d, i) => <path key={d} className={`o-${i + 1}`} d={d} fill="none" strokeWidth="8" />)}
            <circle className="o-5" cx="48.91" cy="46.16" r="4" />
            <Needle deg={deg} ink="currentColor" />
          </svg>
          sslah!
        </span>
      </a>
      {open && now ? (
        <p className="brand-tip" role="status">
          <strong>{label}</strong>
          {worst >= 0 ? <span>{t.overallDetail(now.ratio.toFixed(1), `${t[TRIPS[worst][0]]}, ${t[TRIPS[worst][1]]}`, Math.round(ests[worst].road + ests[worst].checkpoints))}</span> : null}
        </p>
      ) : null}
    </div>
  );
}
