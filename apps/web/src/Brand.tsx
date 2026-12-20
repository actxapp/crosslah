// Header logo with a live needle: it points at the overall car traffic right now (both crossings, both ways).
// Shapes are the ones tools/brand/logo.mjs generates for icon.svg and the splash; keep them in step.
import { useEffect, useState } from 'react';
import { useApp } from './lib/store';
import type { Crossing, Direction } from './lib/types';
import { gaugeAngle, liveNow, overall } from './lib/gauge';
import { useDriveEstimate } from './views/Home';

const ARC_G = 'M15.09 46.16A18 18 0 0 1 18.21 28.43';
const ARC_A = 'M20.43 26.21A18 18 0 0 1 43.57 26.21';
const ARC_R = 'M45.79 28.43A18 18 0 0 1 48.91 46.16';
const NEEDLE = 'M19.78 35.55L32.82 37.74L31.18 42.26Z';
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
  const label = now ? t.overallNow(t.traffic[now.level]) : t.overallWait;

  // the Now button's ring wears the same colour as the needle (green, amber, red); none without live data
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
          <path d={ARC_G} fill="none" stroke="#3fc489" strokeWidth="6.5" />
          <path d={ARC_A} fill="none" stroke="#f2c94c" strokeWidth="6.5" />
          <path d={ARC_R} fill="none" stroke="#ff6b6b" strokeWidth="6.5" />
          <circle cx="48.91" cy="46.16" r="3.25" fill="#ff6b6b" />
          <Needle deg={deg} ink="#fff" hub="#1f5fbf" />
        </svg>
        <span className="wordmark" aria-hidden="true">
          cr
          <svg className="lg-o" viewBox="11 17 42 33">
            <circle className="o-g" cx="15.09" cy="46.16" r="4" />
            <path className="o-g" d={ARC_G} fill="none" strokeWidth="8" />
            <path className="o-a" d={ARC_A} fill="none" strokeWidth="8" />
            <path className="o-r" d={ARC_R} fill="none" strokeWidth="8" />
            <circle className="o-r" cx="48.91" cy="46.16" r="4" />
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
