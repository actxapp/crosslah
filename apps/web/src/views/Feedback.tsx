// Gear menu › Send feedback. Anonymous: no name or email. Turnstile checks a person is sending (the Worker verifies it).
// The message is kept 2 months; the face rating only adds to a running total and is never stored with the message.
// It is shown as sent at once and goes in the background (lib/outbox.ts); if that fails the form is back as it was.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { feedback, useFeedback } from '../lib/feedback';
import type { Draft, Topic } from '../lib/outbox';
import { useApp } from '../lib/store';
import { APP_COMMIT, APP_VERSION } from '../lib/update';

const TOPICS: Topic[] = ['times', 'broken', 'idea', 'praise', 'other'];
const FACE_MOUTH = ['', 'M8.5 16.5c2-2 5-2 7 0', 'M9 15.5h6', 'M8.5 14.5c2 2 5 2 7 0', 'M8 14c2 3.5 6 3.5 8 0'];
export type Screen = 'now' | 'plan' | 'map' | 'cameras' | 'settings' | 'how' | 'other';

export default function Feedback({ from }: { from: Screen }) {
  const { t } = useApp();
  const sent = useFeedback();
  useLayoutEffect(() => feedback.open(), []); // a new visit after a sent one starts with an empty form
  const unseen = sent.step === 'failed' && !sent.seen;
  useEffect(() => { if (unseen) feedback.open(); }, [unseen]); // it says so here: no need for the line on other pages

  if (feedback.thanks()) {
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

  if (sent.asking) return <div className="view fb"><div className="fb-done" role="status"><h1>{t.verifying}</h1><p>{t.fbTick}</p></div></div>;
  return <Form from={from} draft={sent.draft} why={sent.why} n={sent.n} />;
}

function Form({ from: here, draft, why, n }: { from: Screen; draft: Draft | null; why: 'error' | 'busy' | null; n: number }) {
  const { t, lang } = useApp();
  const [topic, setTopic] = useState<Topic | null>(draft?.topic ?? null);
  const [face, setFace] = useState<number | null>(draft?.face ?? null);
  const [body, setBody] = useState(draft?.body ?? '');
  const [withScreen, setWithScreen] = useState(draft?.withScreen ?? true);
  const [need, setNeed] = useState(false);
  const from = draft?.from ?? here;
  const version = `${APP_VERSION}+${APP_COMMIT}`;
  const screenName = { now: t.tabNow, plan: t.plan, map: t.map, cameras: t.cameras, settings: t.settings, how: t.howLink, other: '' }[from];
  // back after a failure: the reason is next to Send, so go there (each time, also when it is the same one)
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!why) return;
    note.current?.focus({ preventScroll: true });
    note.current?.scrollIntoView({ block: 'center' });
  }, [why, n]);
  // after a failure, what is changed here is what is kept
  useEffect(() => { feedback.edit({ topic, face, body, withScreen, from, lang }); }, [topic, face, body, withScreen, from, lang]);

  const send = () => {
    if (!body.trim() && face == null) { setNeed(true); return; }
    setNeed(false);
    void feedback.send({ topic, face, body, withScreen, from, lang });
  };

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
            <button key={f} type="button" aria-pressed={face === f} onClick={() => { setFace(face === f ? null : f); setNeed(false); }}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><circle cx="9" cy="10" r="0.6" /><circle cx="15" cy="10" r="0.6" /><path d={FACE_MOUTH[f]} /></svg>
              <span>{t.fbFaces[f]}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <label className="fb-msg">
        <span>{t.fbMsgL}</span>
        <textarea rows={5} maxLength={1000} value={body} placeholder={t.fbMsgPh} onChange={(e) => { setBody(e.target.value); setNeed(false); }} />
        <small className="muted">{body.length.toLocaleString('en-SG')} / 1,000</small>
      </label>

      <label className="fb-check">
        <input type="checkbox" checked={withScreen} onChange={(e) => setWithScreen(e.target.checked)} />
        <span>{t.fbScreen([screenName, `v${version}`].filter(Boolean).join(' · '))}</span>
      </label>

      <p className="muted small">{t.fbCheck}</p>
      {need || why ? <p key={need ? 'need' : n} ref={note} tabIndex={-1} className="banner" role="alert">{need ? t.fbNeed : why === 'busy' ? t.fbTooMany : t.fbErr}</p> : null}
      <button type="button" className="btn primary fb-send" onClick={send}>{t.fbSend}</button>
      <p className="muted small">{t.fbNote} <a href="#/privacy">{t.privacyLink}</a></p>
    </div>
  );
}
