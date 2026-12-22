import { describe, expect, it } from 'vitest';
import { TAB_ORDER, feedbackFrom, litTab, pageKey, quickestCrossing, shownCrossing, tabIndex } from './nav';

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
    // left to right on the glass bar: Plan, Map, Now, Cameras, Settings
    expect(tabIndex('#/plan')).toBe(0);
    expect(tabIndex('#/routes')).toBe(1);
    expect(tabIndex('#/')).toBe(2);
    expect(tabIndex('#/cameras')).toBe(3);
    expect(tabIndex('#/settings')).toBe(4);
    expect(tabIndex('#/privacy')).toBe(5);
    expect(tabIndex('#/plan/cross')).toBe(0);
    expect(tabIndex('#/routes/x')).toBe(5);
    expect(pageKey('#/trends')).toBe('#/plan');
    expect(pageKey('')).toBe('#/');
  });
});

describe('litTab (glass tab bar, 19 Dec 2026)', () => {
  it('lights the tab each page sits under', () => {
    expect(TAB_ORDER).toEqual(['#/plan', '#/map', '#/', '#/cameras', '#/settings']);
    expect(litTab('')).toBe('#/');
    expect(litTab('#/trends')).toBe('#/plan');
    expect(litTab('#/plan/cross')).toBe('#/plan');
    expect(litTab('#/routes/170')).toBe('#/map');
    expect(litTab('#/privacy')).toBe('#/settings');
    expect(litTab('#/feedback')).toBe('#/settings');
    expect(litTab('#/check')).toBeNull();
  });
});

describe('shownCrossing (v1.5: one crossing across the app)', () => {
  it("uses Now's quickest until the visitor picks one, then keeps the pick", () => {
    expect(shownCrossing(null, 'second_link')).toBe('second_link');
    expect(shownCrossing('causeway', 'second_link')).toBe('causeway');
  });
});

describe('quickestCrossing', () => {
  it('picks the crossing with fewer minutes, Causeway on a tie or without data', () => {
    expect(quickestCrossing(40, 30)).toBe('second_link');
    expect(quickestCrossing(30, 40)).toBe('causeway');
    expect(quickestCrossing(30, 30)).toBe('causeway');
    expect(quickestCrossing(null, 30)).toBe('second_link');
    expect(quickestCrossing(null, null)).toBe('causeway');
  });
});
