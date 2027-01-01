// The steps of a trip as a plain list (v2.0.0): an icon, where, when and how long. Gantry, Answer, Passport, Shophouse and Dial
// draw it in their own way with CSS; Strait has its bands.
import type { StepsProps, TripStep } from './types';
import { useApp } from '../lib/store';

const STEP: Record<string, string> = {
  bus: 'M5 6.4A2.4 2.4 0 0 1 7.4 4h9.2A2.4 2.4 0 0 1 19 6.4v8.7a2.4 2.4 0 0 1-2.4 2.4H7.4A2.4 2.4 0 0 1 5 15.1ZM5 11.5h14M8 17.5V20M16 17.5V20',
  ciq: 'M4 20V9l8-5 8 5v11M9 20v-6h6v6', bridge: 'M3 17h18M3 13c5 0 7-2 7-6M21 13c-5 0-7-2-7-6M6 17v3M18 17v3M10 7v10M14 7v10', walk: 'M13 4.6a1.7 1.7 0 1 0 .01 0M12.6 8.4 9 10.6l-.8 3M12.6 8.4l-1 5 3 2.6.8 4.2M11.6 13.4l-1 3.2-2.4 3.6M12.8 9l2 2.4 2.6.8', end: 'M12 21s6.5-5.6 6.5-10.5a6.5 6.5 0 0 0-13 0C5.5 15.4 12 21 12 21ZM12 12.6a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4',
};
export const StepIco = ({ k }: { k: string }) => <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d={STEP[k] ?? (k === 'over' ? STEP.walk! : STEP.bus!)} /></svg>;

export function StepList({ steps, clock }: StepsProps) {
  const { t } = useApp();
  return (
    <ol className="lk-steps">
      {steps.map((s: TripStep, i) => (
        <li key={i} className={`on-${s.side}${i === steps.length - 1 ? ' last' : ''}`}>
          <span className="lk-ico" aria-hidden="true"><StepIco k={s.k} /></span>
          <div><b>{s.title}{s.chip}</b><span><time dateTime={new Date(s.at).toISOString()}>{clock(s.at)}</time>{s.sub ? <> · {s.sub}</> : null}</span></div>
          {s.min >= 1 ? <strong className="lk-min">{Math.round(s.min)} <small>{t.min}</small></strong> : null}
        </li>
      ))}
    </ol>
  );
}
