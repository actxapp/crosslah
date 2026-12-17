import { createHash } from 'node:crypto';

/**
 * Build-time only. WhatsApp, Telegram and others cache a link preview by its image URL, so a new card is
 * ignored until their cache expires. A hash of the image's bytes in the URL makes a changed card a new URL.
 */
export function versionImage(html: string, path: string, bytes: Uint8Array): string {
  const v = createHash('sha256').update(bytes).digest('hex').slice(0, 8);
  return html.replaceAll(`${path}"`, `${path}?v=${v}"`);
}
