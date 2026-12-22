import { useState } from 'react';
import { alertCategory, alertsFor, alertWhen, stripStamp, type Alert } from '../lib/alerts';
import { useApp } from '../lib/store';
import type { Crossing } from '../lib/types';
import { Pills } from '../ui';

/** LTA traffic incidents near one checkpoint: open now, and cleared within the last day. */
export default function Alerts() {
  const { t, lang, now, advisories } = useApp();
  const [c, setC] = useState<Crossing>('causeway');
  const { open, earlier, stale } = alertsFor(advisories, c, now);
  const item = (a: Alert) => (
    <li key={`${a.first}|${a.message}`} className={`alert-row cat-${alertCategory(a.type)}${a.closed ? ' closed' : ''}`}>
      <span className="nk">{t.alertCat[alertCategory(a.type)]}</span>{' '}
      <time dateTime={a.first}>{alertWhen(a.first, lang)}</time>
      {a.closed ? <span className="muted small"> · {t.alertCleared} {alertWhen(a.closed, lang)}</span> : null}
      <p lang="en">{stripStamp(a.message)}</p>
    </li>
  );
  return (
    <div className="view alerts">
      <h1 className="view-h">{t.alertsH}</h1>
      <Pills<Crossing> label={t.alertsH} value={c} onChange={setC} options={[{ v: 'causeway', label: t.placeWdl }, { v: 'second_link', label: t.placeTuas }]} />
      <h2 className="set-h">{t.alertsOpen}</h2>
      {open.length ? <ul className="alert-list">{open.map(item)}</ul> : <p className="muted">{stale ? t.alertsStale : t.alertsNone}</p>}
      {earlier.length ? (
        <>
          <h2 className="set-h">{t.alertsEarlier}</h2>
          <ul className="alert-list">{earlier.map(item)}</ul>
        </>
      ) : null}
      <p className="muted small">{t.alertsNote}</p>
    </div>
  );
}
