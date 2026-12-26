import { useSyncExternalStore } from 'react';
import { turnstileToken } from '../tracker/sharing';
import { Outbox, type Post } from './outbox';
import { APP_COMMIT, APP_VERSION, holdUpdates } from './update';

/** Turnstile checks a person is sending, then the Worker saves it. Closing the app during the check loses it; once the
 *  check is over, keepalive lets it arrive all the same. */
export const post: Post = async (d, signal, ask) => {
  const turnstile = await turnstileToken('feedback', ask);
  if (signal.aborted) return 0;
  const r = await fetch('/feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    keepalive: true,
    signal,
    body: JSON.stringify({
      turnstile, topic: d.topic ?? 'other', rating: d.face, body: d.body.trim(), lang: d.lang,
      version: d.withScreen ? `${APP_VERSION}+${APP_COMMIT}` : null, screen: d.withScreen ? d.from : null,
    }),
  });
  return r.status;
};

export const feedback = new Outbox(post, () => navigator.onLine);
holdUpdates(feedback.unsent);
export const useFeedback = () => useSyncExternalStore(feedback.subscribe, feedback.get);

// closing the page before it has gone: the browser asks first (where it can)
const ask = (e: BeforeUnloadEvent) => e.preventDefault();
if (typeof window !== 'undefined') {
  feedback.subscribe(() => (feedback.get().step === 'sending' ? addEventListener : removeEventListener)('beforeunload', ask));
}
