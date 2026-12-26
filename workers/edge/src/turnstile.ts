/** What a bot check was made for. The page names it (`turnstileToken` in apps/web/src/tracker/sharing.ts). */
export type Action = 'share' | 'feedback' | 'traffic';

// Cloudflare's published test secrets (always pass, always fail, already used): only for local runs, and what they
// answer for the site and the action is made up
const TEST_SECRET = /^[123]x0{20,}/;

// v1.6.12 pages name no action. One left open over the update may hold its reload while feedback is unsent (update.ts),
// so a check without an action still counts until this day; one made for something else never does.
export const OLD_TABS_UNTIL = Date.parse('2026-12-30T00:00:00+08:00');

export interface TurnstileDeps {
  secret: string;
  /** the site this request came to: the check must have been made there */
  host: string;
  action: Action;
  now: number;
  fetch: (url: string, init: { method: string; body: FormData }) => Promise<Response>;
}

/** Checks a Turnstile token with Cloudflare: solved, on this site, for this action. A Response to send back when it fails, else null. */
export async function checkTurnstile(token: unknown, d: TurnstileDeps): Promise<Response | null> {
  if (typeof token !== 'string' || !token) return Response.json({ error: 'turnstile_required' }, { status: 400 });
  const form = new FormData();
  form.append('secret', d.secret);
  form.append('response', token);
  // remoteip deliberately not sent: we never handle client IPs
  const res = await d.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const v = (await res.json()) as { success: boolean; hostname?: string; action?: string };
  const action = v.action === d.action || (!v.action && d.now < OLD_TABS_UNTIL);
  const ours = TEST_SECRET.test(d.secret) || (v.hostname === d.host && action);
  return v.success && ours ? null : Response.json({ error: 'turnstile_failed' }, { status: 403 });
}
