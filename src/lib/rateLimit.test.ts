import { beforeEach, describe, expect, it } from 'vitest';
import { rateLimit, resetRateLimits } from './rateLimit';

describe('rateLimit', () => {
  beforeEach(() => resetRateLimits());

  it('allows up to the limit, then refuses with 429', () => {
    for (let i = 0; i < 3; i++) rateLimit('k', 3, 1000, 0);
    expect(() => rateLimit('k', 3, 1000, 10)).toThrow(expect.objectContaining({ statusCode: 429 }));
  });

  it('starts a fresh window after it ends', () => {
    for (let i = 0; i < 3; i++) rateLimit('k', 3, 1000, 0);
    expect(() => rateLimit('k', 3, 1000, 1001)).not.toThrow();
  });

  it('counts each key separately', () => {
    for (let i = 0; i < 3; i++) rateLimit('a', 3, 1000, 0);
    expect(() => rateLimit('b', 3, 1000, 0)).not.toThrow();
  });
});
