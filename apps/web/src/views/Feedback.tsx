// Gear menu › Send feedback. Anonymous: no name or email. Turnstile checks a person is sending (the Worker verifies it).
// The message is kept 2 months; the face rating only adds to a running total and is never stored with the message.
import { useState } from 'react';
import { useApp } from '../lib/store';
import { APP_COMMIT, APP_VERSION } from '../lib/update';
import { turnstileToken } from '../tracker/sharing';

type Topic = 'times' | 'broken' | 'idea' | 'praise' | 'other';
const TOPICS: Topic[] = ['times', 'broken', 'idea', 'praise', 'other'];
const FACE_MOUTH = ['', 'M8.5 16.5c2-2 5-2 7 0', 'M9 15.5h6', 'M8.5 14.5c2 2 5 2 7 0', 'M8 14c2 3.5 6 3.5 8 0'];
export type Screen = 'now' | 'plan' | 'map' | 'cameras' | 'settings' | 'how' | 'other';

export default function Feedback({ from }: { from: Screen }) {
  const { t, lang } = useApp();
  const [topic, setTopic] = useState<Topic | null>(null);
  const [face, setFace] = useState<number | null>(null);
  const [body, setBody] = useState('');
  const [withScreen, setWithScreen] = useState(true);
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error' | 'busy' | 'need'>('idle');
  const version = `${APP_VERSION}+${APP_COMMIT}`;
  const screenName = { now: t.tabNow, plan: t.plan, map: t.map, cameras: t.cameras, settings: t.settings, how: t.howLink, other: '' }[from];

  const send = async () => {
    if (!body.trim() && face == null) { setState('need'); return; }
    setState('sending');
    try {
      const turnstile = await turnstileToken();
      const r = await fetch('/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ turnstile, topic: topic ?? 'other', rating: face, body: body.trim(), lang, version: withScreen ? version : null, screen: withScreen ? from : null }),
      });
      setState(r.ok ? 'sent' : r.status === 429 ? 'busy' : 'error');
    } catch {
      setState('error');
    }
  };

  if (state === 'sent') {
    return (
      <div className="view fb">
        <div className="fb-done" role="status">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" pathLength={1} /><path d="M16.5 9l-6 6-3-3" pathLength={1} /></svg>
          <h1>{t.fbSentH}</h1>
          <p>{t.fbSentBody}</p>
          <a className="btn" href="#/">{t.fbDone}</a>
        </div>
      </div>
    );
  }

  return (
    <div className="view fb">
      <h1>{t.fbH}</h1>
      <p className="muted">{t.fbIntro}</p>

      <fieldset>
        <legend>{t.fbTopicL}</legend>
        <div className="chips">
          {TOPICS.map((k) => (
            <button key={k} type="button" aria-pressed={topic === k} onClick={() => setTopic(topic === k ? null : k)}>{t.fbTopics[k]}</button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>{t.fbRateL} <span className="muted">{t.optional}</span></legend>
        <div className="fb-faces">
          {[1, 2, 3, 4].map((f) => (
            <button key={f} type="button" aria-pressed={face === f} onClick={() => setFace(face === f ? null : f)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><circle cx="9" cy="10" r="0.6" /><circle cx="15" cy="10" r="0.6" /><path d={FACE_MOUTH[f]} /></svg>
              <span>{t.fbFaces[f]}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <label className="fb-msg">
        <span>{t.fbMsgL}</span>
        <textarea rows={5} maxLength={1000} value={body} placeholder={t.fbMsgPh} onChange={(e) => { setBody(e.target.value); if (state === 'need') setState('idle'); }} />
        <small className="muted">{body.length.toLocaleString('en-SG')} / 1,000</small>
      </label>

      <label className="fb-check">
        <input type="checkbox" checked={withScreen} onChange={(e) => setWithScreen(e.target.checked)} />
        <span>{t.fbScreen([screenName, `v${version}`].filter(Boolean).join(' · '))}</span>
      </label>

      <p className="muted small">{t.fbCheck}</p>
      {state === 'need' || state === 'error' || state === 'busy' ? (
        <p className="banner" role="alert">{state === 'need' ? t.fbNeed : state === 'busy' ? t.fbTooMany : t.fbErr}</p>
      ) : null}
      <button type="button" className="btn primary fb-send" onClick={send} disabled={state === 'sending'}>{state === 'sending' ? t.fbSending : t.fbSend}</button>
      <p className="muted small">{t.fbNote} <a href="#/privacy">{t.privacyLink}</a></p>
    </div>
  );
}
