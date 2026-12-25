// Feedback is shown as sent the moment Send is tapped and goes to the server in the background, wherever the visitor is
// in the app by then. If it fails, the form comes back just as it was, with why (or a line on the page they are on).
// The words stay in memory only: nothing is written to the phone.
import type { Screen } from '../views/Feedback';

export type Topic = 'times' | 'broken' | 'idea' | 'praise' | 'other';
export type Draft = { topic: Topic | null; face: number | null; body: string; withScreen: boolean; from: Screen; lang: string };
export type Sent = {
  step: 'idle' | 'sending' | 'sent' | 'failed';
  /** what is on its way, or did not go */
  draft: Draft | null;
  why: 'error' | 'busy' | null;
  /** the visitor has seen that it failed */
  seen: boolean;
  /** Cloudflare is waiting for a tick in its box: too early for a thank you */
  asking: boolean;
  /** how many attempts have failed, so the same message is said again */
  n: number;
};
/** Sends it and gives the HTTP status; `ask` tells when Cloudflare needs the visitor, and when that is done. */
export type Post = (d: Draft, signal: AbortSignal, ask: (needed: boolean) => void) => Promise<number>;
const IDLE: Sent = { step: 'idle', draft: null, why: null, seen: true, asking: false, n: 0 };
const HOLD_MS = 30 * 60_000;
export const LIMIT_MS = 90_000;

export class Outbox {
  private s: Sent = IDLE;
  private failedAt = 0;
  private subs = new Set<() => void>();
  private post: Post;
  private online: () => boolean;
  constructor(post: Post, online: () => boolean = () => true) { this.post = post; this.online = online; }

  get = () => this.s;
  subscribe = (fn: () => void) => { this.subs.add(fn); return () => { this.subs.delete(fn); }; };
  private set(s: Sent) { this.s = s; this.subs.forEach((f) => f()); }
  private fail(draft: Draft, why: 'error' | 'busy') { this.failedAt = Date.now(); this.set({ step: 'failed', draft, why, seen: false, asking: false, n: this.s.n + 1 }); }

  /** Say thank you: it was sent, or is on its way. */
  thanks = () => (this.s.step === 'sending' && !this.s.asking) || this.s.step === 'sent';

  async send(draft: Draft): Promise<void> {
    if (this.s.step === 'sending') return;
    if (!this.online()) return this.fail(draft, 'error');
    this.set({ ...this.s, step: 'sending', draft, why: null, seen: true, asking: false });
    // past the limit the attempt is called off, so it cannot arrive later on top of a second one
    const off = new AbortController();
    const over = new Promise<number>((r) => off.signal.addEventListener('abort', () => r(0)));
    const limit = setTimeout(() => off.abort(), LIMIT_MS);
    let live = true;
    const ask = (asking: boolean) => { if (live) this.set({ ...this.s, asking }); };
    const status = await Promise.race([this.post(draft, off.signal, ask).catch(() => 0), over]);
    live = false;
    clearTimeout(limit);
    if (status >= 200 && status < 300) this.set({ ...IDLE, step: 'sent' });
    else this.fail(draft, status === 429 ? 'busy' : 'error');
  }

  /** The feedback page is on screen: a sent one makes way for an empty form, a failed one has been seen. */
  open = () => {
    if (this.s.step === 'sent') this.set(IDLE);
    else if (this.s.step === 'failed' && !this.s.seen) this.set({ ...this.s, seen: true });
  };

  /** The form was changed after a failure: keep that, not the first version. Emptied, there is nothing left to send. */
  edit = (draft: Draft) => {
    if (this.s.step === 'failed') this.set(draft.body.trim() || draft.face != null ? { ...this.s, draft } : IDLE);
  };

  /** Something would be lost by a reload now: on its way, or failed in the last half hour. */
  unsent = () => this.s.step === 'sending' || (this.s.step === 'failed' && Date.now() - this.failedAt < HOLD_MS);
}
