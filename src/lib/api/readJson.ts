import { ValidationError } from '@/lib/errors/AppError';

/** `req.json()` throws a SyntaxError on a malformed body, which would surface as a 500. Make it a 422. */
export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ValidationError('Request body must be valid JSON');
  }
}

/** Same, for a JSON string carried inside a multipart form field. */
export function parseJsonField(raw: string, fieldName: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new ValidationError(`The "${fieldName}" field must be valid JSON`);
  }
}
