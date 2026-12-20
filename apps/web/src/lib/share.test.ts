import { describe, expect, it } from 'vitest';
import { shareLinks } from './share';

describe('shareLinks', () => {
  const l = shareLinks('https://crosslah.app/', 'Jam or not? Check first lah!');
  it('tags each link with its channel so arrivals can be counted', () => {
    expect(l.whatsapp).toBe('https://wa.me/?text=Jam%20or%20not%3F%20Check%20first%20lah!%20https%3A%2F%2Fcrosslah.app%2F%3Fs%3Dwhatsapp');
    expect(l.telegram).toBe('https://t.me/share/url?url=https%3A%2F%2Fcrosslah.app%2F%3Fs%3Dtelegram&text=Jam%20or%20not%3F%20Check%20first%20lah!');
    expect(l.messenger).toBe('fb-messenger://share/?link=https%3A%2F%2Fcrosslah.app%2F%3Fs%3Dmessenger');
    expect(l.x).toBe('https://x.com/intent/post?text=Jam%20or%20not%3F%20Check%20first%20lah!&url=https%3A%2F%2Fcrosslah.app%2F%3Fs%3Dx');
    expect(l.facebook).toBe('https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fcrosslah.app%2F%3Fs%3Dfacebook');
    expect(l.share).toBe('https://crosslah.app/?s=share');
  });
});
