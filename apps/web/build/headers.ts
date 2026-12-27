import { createHash } from 'node:crypto';

/**
 * Build-time only: the safety headers sent with every page and file (dist/_headers). The Content-Security-Policy
 * tells the browser to run only the app's own scripts, to connect only to the services the app uses, and to let no
 * other site show the app in a frame. Inline scripts are allowed by the hash of their text, worked out from the
 * built pages, so editing one needs nothing here. Using a new outside service (a script, a frame, a fetch) does.
 *
 * Cloudflare's Bot Fight Mode adds an inline script of its own to each page. Its text changes every time, so no hash
 * can allow it: the browser skips it and notes that in the console. Nothing here uses its result.
 */
const TURNSTILE = 'https://challenges.cloudflare.com';
// Cloudflare Web Analytics: Cloudflare adds this script to each page itself. The file's path changes, so the whole host is
// allowed. It reports to /cdn-cgi/rum on this site. The Privacy Notice describes it.
const ANALYTICS = 'https://static.cloudflareinsights.com';
// the ICA posts, shown only when asked for (IcaPosts.tsx); Facebook sends www on to web.facebook.com in some places
const FACEBOOK = 'https://*.facebook.com';
const MAX_LINE = 2000; // Cloudflare's limit for a line of _headers

/** The inline scripts a browser would run (JSON-LD is data, never run). */
export function inlineScripts(html: string): string[] {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attrs]) => !/\bsrc\s*=/i.test(attrs) && !/application\/ld\+json/i.test(attrs))
    .map(([, , code]) => code);
}

/** `connect`: the addresses the app fetches from; empty ones and paths on this site are left out. */
export function csp(pages: string[], connect: (string | undefined)[]): string {
  const hashes = pages.flatMap(inlineScripts).map((s) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`);
  const hosts = connect.filter((u): u is string => !!u && !u.startsWith('/')).map((u) => new URL(u).origin);
  const uniq = (...v: string[]) => [...new Set(v)].join(' ');
  return [
    "default-src 'self'",
    `script-src ${uniq("'self'", ...hashes, TURNSTILE, ANALYTICS)}`,
    "style-src 'self' 'unsafe-inline'",
    // any https picture: a camera frame's host is LTA's to choose (data.gov.sg, or DataMall's when that fails)
    "img-src 'self' data: blob: https:",
    `connect-src ${uniq("'self'", ...hosts)}`,
    // MapLibre starts its worker from a blob; Safari before 15.5 reads child-src instead
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    `frame-src ${TURNSTILE} ${FACEBOOK}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** public/_headers with the safety headers for every path added at the end. */
export function withSecurityHeaders(file: string, policy: string): string {
  const out = `${file.trimEnd()}
/*
  Content-Security-Policy: ${policy}
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
`;
  if (out.split('\n').some((l) => l.length >= MAX_LINE)) throw new Error('_headers: a line is over 2,000 characters, so Cloudflare would skip it');
  return out;
}
