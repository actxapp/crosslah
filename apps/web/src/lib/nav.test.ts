import { describe, expect, it } from 'vitest';
import { TAB_ORDER, feedbackFrom, litTab, pageKey, quickestCrossing, savesMin, savesShown, shownCrossing, tabIndex } from './nav';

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

describe('savesMin (v1.6.0)', () => {
  it('names the quicker crossing and the gap', () => expect(savesMin(33, 42)).toEqual({ c: 'causeway', min: 9 }));
  it('works the other way round', () => expect(savesMin(50, 41)).toEqual({ c: 'second_link', min: 9 }));
  it('stays quiet under 5 minutes', () => expect(savesMin(30, 33)).toBeNull());
  it('says 5 minutes', () => expect(savesMin(30, 35)).toEqual({ c: 'causeway', min: 5 }));
  it('needs both times', () => { expect(savesMin(null, 20)).toBeNull(); expect(savesMin(20, undefined)).toBeNull(); });
  it('says nothing when the quicker time may itself be more (v2.2.0)', () => {
    expect(savesMin(50, 90, { causeway: true })).toBeNull(); expect(savesMin(90, 50, { second_link: true })).toBeNull();
    expect(savesMin(50, 90, { second_link: true })).toEqual({ c: 'causeway', min: 40 }); // the slower one only takes longer still
  });
});

describe('savesShown (review fix)', () => {
  it('kept when the board shows about the same gap', () => {
    expect(savesShown({ c: 'second_link', min: 9 }, 8)).toEqual({ c: 'second_link', min: 9 });
  });
  it('hidden when the board gap is far from it (this visitor\'s TomTom moved the board)', () => {
    expect(savesShown({ c: 'second_link', min: 9 }, 3)).toBeNull();
  });
  it('nothing in, nothing out', () => {
    expect(savesShown(null, 8)).toBeNull();
  });
});
