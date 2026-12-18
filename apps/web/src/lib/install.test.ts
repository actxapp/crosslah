import { describe, expect, it } from 'vitest';
import { installWay, shouldInvite, type InstallWay } from './install';

const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  iphoneInstagram: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0.30.109 (iPhone15,2; iOS 18_2; en_SG)',
  androidFacebook: 'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.81 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.40.108;]',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidFirefox: 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
  macSafari16: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  winFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
};
const way = (ua: string, o: Partial<{ canPrompt: boolean; standalone: boolean; touch: number }> = {}) =>
  installWay(ua, { canPrompt: false, standalone: false, touch: 0, ...o });

describe('installWay', () => {
  it('sees the app already installed first', () => {
    expect(way(UA.androidChrome, { standalone: true, canPrompt: true })).toBe('installed');
    expect(way(UA.iphoneSafari, { standalone: true })).toBe('installed');
  });
  it('sends in-app browsers out to Safari or Chrome', () => {
    expect(way(UA.iphoneInstagram, { touch: 5 })).toBe('inapp');
    expect(way(UA.androidFacebook, { touch: 5 })).toBe('inapp');
  });
  it('uses the browser install box when it is offered', () => {
    expect(way(UA.androidChrome, { canPrompt: true })).toBe('prompt');
    expect(way(UA.macChrome, { canPrompt: true })).toBe('prompt');
  });
  it('shows the Share steps on iPhone and on an iPad that calls itself a Mac', () => {
    expect(way(UA.iphoneSafari, { touch: 5 })).toBe('ios');
    expect(way(UA.iphoneChrome, { touch: 5 })).toBe('ios');
    expect(way(UA.macSafari, { touch: 5 })).toBe('ios');
  });
  it('points Android without the install box to the browser menu', () => {
    expect(way(UA.androidFirefox)).toBe('android-menu');
    expect(way(UA.androidChrome)).toBe('android-menu');
  });
  it('shows Add to Dock on Mac Safari 17 or later only', () => {
    expect(way(UA.macSafari)).toBe('mac-safari');
    expect(way(UA.macSafari16)).toBe('none');
  });
  it('has nothing to offer on desktop Firefox or desktop Chrome without the install box', () => {
    expect(way(UA.winFirefox)).toBe('none');
    expect(way(UA.macChrome)).toBe('none');
  });
});

describe('shouldInvite', () => {
  const ok = { asked: false, way: 'ios' as InstallWay, otherPopupThisVisit: false, home: true, ready: true };
  it('invites once the times are shown on the home page of a first visit', () => {
    expect(shouldInvite(ok)).toBe(true);
  });
  it('waits for a visit without the location popup, and never asks twice', () => {
    expect(shouldInvite({ ...ok, otherPopupThisVisit: true })).toBe(false);
    expect(shouldInvite({ ...ok, asked: true })).toBe(false);
    expect(shouldInvite({ ...ok, home: false })).toBe(false);
    expect(shouldInvite({ ...ok, ready: false })).toBe(false);
  });
  it('never invites when installed or when the browser cannot install', () => {
    expect(shouldInvite({ ...ok, way: 'installed' })).toBe(false);
    expect(shouldInvite({ ...ok, way: 'none' })).toBe(false);
  });
});
