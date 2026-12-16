import { describe, expect, it } from 'vitest';
import { pickCommit } from './commit';

describe('pickCommit (version stamp)', () => {
  const sha = '97063d1e5c0ffee1234567890abcdef12345678';
  it('uses a real commit hash from the build service', () => {
    expect(pickCommit([sha], () => null)).toBe('97063d1');
  });
  it('accepts the 64-character hashes of SHA-256 repositories', () => {
    expect(pickCommit([], () => '97063d1aa711c89a7ad817bc2faf517de3245272f3d668c240feca00edaebc21\n')).toBe('97063d1');
  });
  it('skips a branch name such as "main" and asks git instead', () => {
    expect(pickCommit(['main', undefined], () => 'a1b2c3d')).toBe('a1b2c3d');
  });
  it('never shows something that is not a hash', () => {
    expect(pickCommit(['main'], () => 'main')).toBe('unknown');
    expect(pickCommit([], () => null)).toBe('unknown');
  });
});
