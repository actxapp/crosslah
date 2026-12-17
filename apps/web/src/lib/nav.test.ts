import { describe, expect, it } from 'vitest';
import { feedbackFrom, pageKey, tabIndex } from './nav';

describe('feedbackFrom', () => {
  it('keeps the last main screen when the user goes Map → Settings → Feedback', () => {
    let s = feedbackFrom(null, '#/map');
    s = feedbackFrom(s, '#/settings');
    s = feedbackFrom(s, '#/feedback');
    expect(s).toBe('map');
  });
  it('is not changed by the pages inside Settings', () => {
    let s = feedbackFrom(null, '#/cameras');
    for (const h of ['#/settings', '#/privacy', '#/how', '#/settings', '#/feedback']) s = feedbackFrom(s, h);
    expect(s).toBe('cameras');
  });
  it('is null until a main screen is seen', () => {
    expect(feedbackFrom(null, '#/settings')).toBeNull();
    expect(feedbackFrom(null, '#/')).toBe('now');
    expect(feedbackFrom(null, '#/trends')).toBe('plan');
  });
});

describe('tabIndex and pageKey', () => {
  it('puts each page under its tab', () => {
    expect(tabIndex('#/')).toBe(0);
    expect(tabIndex('#/routes')).toBe(2);
    expect(tabIndex('#/settings')).toBe(4);
    expect(tabIndex('#/privacy')).toBe(5);
    expect(pageKey('#/trends')).toBe('#/plan');
    expect(pageKey('')).toBe('#/');
  });
});
