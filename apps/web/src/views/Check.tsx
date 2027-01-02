import { useState } from 'react';
import { useApp } from '../lib/store';
import { spanText } from '../lib/timetext';
import { useTomTom } from '../lib/tomtom';
import type { Crossing, Direction } from '../lib/types';
import { useDriveEstimate } from './Home';

// Owner's check (#/check, not linked): our official-data estimate next to TomTom's live traffic for the same trips.
// TomTom results are shown here only and never stored. Each load spends four calls of the daily allowance.
const TRIPS: [Crossing, Direction][] = [['causeway', 'sg_to_jb'], ['causeway', 'jb_to_sg'], ['second_link', 'sg_to_jb'], ['second_link', 'jb_to_sg']];

function Row({ c, d, run }: { c: Crossing; d: Direction; run: number }) {
  const { t } = useApp();
  const e = useDriveEstimate(c, 'car', d, null, true);
  const tt = useTomTom(c, d, run > 0, run);
  const gap = tt ? tt.minutes - Math.round(e.road + e.checkpoints) : null;
  return (
    <tr>
      <th scope="row">{t[c]} · {d === 'sg_to_jb' ? 'SG → JB' : 'JB → SG'}</th>
      <td>{tt ? `${tt.minutes} (+${tt.delay})` : run ? '…' : '–'}</td>
      <td>{Math.round(e.road)}</td>
      <td>{Math.round(e.checkpoints)}</td>
      <td>{spanText(e)}</td>
      <td className={gap != null && Math.abs(gap) > 15 ? 'worse' : ''}>{gap == null ? '–' : gap > 0 ? `+${gap}` : gap}</td>
      <td className="muted small">{e.live.join(', ') || 'typical only'}</td>
    </tr>
  );
}

export default function Check() {
  const [run, setRun] = useState(0);
  return (
    <article className="view check">
      <h1 className="view-h">Estimate check</h1>
      <p className="muted">Our car estimate (official data) next to TomTom live traffic for the same trip, in minutes. TomTom sees road
        traffic, not the counter queues, so a gap is expected at busy hours. Nothing here is saved.</p>
      <button type="button" className="btn" onClick={() => setRun((r) => r + 1)}>{run ? 'Check again' : 'Check now (4 TomTom calls)'}</button>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Trip</th><th>TomTom (delay)</th><th>Our road</th><th>Our checkpoints</th><th>Our range</th><th>TomTom − ours</th><th>Our live inputs</th></tr></thead>
          <tbody>{TRIPS.map(([c, d]) => <Row key={`${c}_${d}`} c={c} d={d} run={run} />)}</tbody>
        </table>
      </div>
      <p className="muted small">Live traffic © TomTom.</p>
    </article>
  );
}
