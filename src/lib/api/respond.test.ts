import { describe, expect, it } from 'vitest';
import { fail } from './respond';
import { ValidationError } from '@/lib/errors/AppError';

function namedError(name: string, message = 'boom'): Error {
  const err = new Error(message);
  err.name = name;
  return err;
}

describe('fail()', () => {
  it('turns an unreachable database into a clear 503, not a generic 500', async () => {
    const res = fail(namedError('MongooseServerSelectionError', 'IP not whitelisted'));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(body.error.message).not.toContain('whitelisted'); // never leak internals
  });

  it('keeps AppErrors as they are', async () => {
    const res = fail(new ValidationError('bad input'));
    expect(res.status).toBe(422);
    expect((await res.json()).error.message).toBe('bad input');
  });

  it('still hides unknown errors behind an opaque 500', async () => {
    const res = fail(new Error('secret internal detail'));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('secret internal detail');
  });
});
