import { describe, expect, it } from 'vitest';
import { versionImage } from './og';

describe('versionImage', () => {
  const html = '<meta property="og:image" content="https://crosslah.app/og.png" /><meta name="twitter:image" content="https://crosslah.app/og.png" />';

  it('adds a content hash so chat apps fetch a changed card again', () => {
    const out = versionImage(html, '/og.png', new Uint8Array([1, 2, 3]));
    expect(out).toMatch(/content="https:\/\/crosslah\.app\/og\.png\?v=[0-9a-f]{8}"/);
    expect(out.match(/og\.png\?v=/g)).toHaveLength(2);
  });

  it('keeps the same URL when the image has not changed', () => {
    const a = versionImage(html, '/og.png', new Uint8Array([1, 2, 3]));
    expect(versionImage(html, '/og.png', new Uint8Array([1, 2, 3]))).toBe(a);
    expect(versionImage(html, '/og.png', new Uint8Array([1, 2, 4]))).not.toBe(a);
  });
});
