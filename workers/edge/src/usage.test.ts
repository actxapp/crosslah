import { describe, expect, it } from 'vitest';
import { feedbackInput, helloItems } from './usage';

describe('helloItems', () => {
  it('counts every open, and the details only on the first open of the day', () => {
    expect(helloItems({ first: false, lang: 'en' })).toEqual([['opens', '']]);
    expect(helloItems({ first: true, lang: 'zh', theme: 'dark', platform: 'ios', installed: true, ref: 'whatsapp', sharing: false })).toEqual([
      ['opens', ''], ['people', ''], ['lang', 'zh'], ['theme', 'dark'], ['platform', 'ios'], ['installed', 'yes'], ['ref', 'whatsapp'], ['sharing', 'off'],
    ]);
  });
  it('never stores a value outside the list', () => {
    const items = helloItems({ first: true, lang: 'xx', theme: '<script>', platform: 'tv', installed: 'maybe', ref: 'evil.com', sharing: 1 })!;
    expect(items).toContainEqual(['lang', 'other']);
    expect(items).toContainEqual(['theme', 'other']);
    expect(items).toContainEqual(['platform', 'other']);
    expect(items).toContainEqual(['installed', 'no']);
    expect(items).toContainEqual(['ref', 'other']);
    expect(items).toContainEqual(['sharing', 'off']);
  });
  it('counts sharing turned on, off or blocked as events', () => {
    expect(helloItems({ event: 'share_on' })).toEqual([['share_on', '']]);
    expect(helloItems({ event: 'share_denied' })).toEqual([['share_denied', '']]);
    expect(helloItems({ event: 'drop_tables' })).toBeNull();
  });
  it('ignores what is not an object', () => {
    expect(helloItems(null)).toBeNull();
    expect(helloItems('hi')).toBeNull();
  });
});

describe('feedbackInput', () => {
  const ok = { topic: 'times', body: '  Took 50 min  ', rating: 2, version: '1.0.6+abc1234', lang: 'ms', screen: 'now' };
  it('keeps a valid message, trimmed', () => {
    expect(feedbackInput(ok)).toEqual({ p_topic: 'times', p_body: 'Took 50 min', p_rating: 2, p_version: '1.0.6+abc1234', p_lang: 'ms', p_screen: 'now' });
  });
  it('takes a rating alone, or a message alone', () => {
    expect(feedbackInput({ ...ok, body: '' })?.p_rating).toBe(2);
    expect(feedbackInput({ ...ok, rating: null })?.p_rating).toBeNull();
  });
  it('refuses an empty one, an unknown topic, a bad rating or a long message', () => {
    expect(feedbackInput({ ...ok, body: ' ', rating: null })).toBeNull();
    expect(feedbackInput({ ...ok, topic: 'spam' })).toBeNull();
    expect(feedbackInput({ ...ok, rating: 7 })).toBeNull();
    expect(feedbackInput({ ...ok, body: 'x'.repeat(1001) })).toBeNull();
  });
  it('drops details that are not in the list instead of storing them', () => {
    expect(feedbackInput({ ...ok, version: 'DROP TABLE', lang: 'fr', screen: 'admin' })).toMatchObject({ p_version: null, p_lang: null, p_screen: null });
  });
});
