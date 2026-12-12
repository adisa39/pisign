import { z } from 'zod';
import { requireSession } from '@/lib/api/requireSession';
import { ok, fail } from '@/lib/api/respond';
import { readJson } from '@/lib/api/readJson';
import { PiPaymentService } from '@/lib/services/PiPaymentService';
import { ValidationError } from '@/lib/errors/AppError';

const bodySchema = z.object({ piPaymentId: z.string().min(1) });

/**
 * Resolves a payment the Pi SDK reported through
 * `onIncompletePaymentFound`. Only the id is taken from the client —
 * the payment's state is re-read from the Pi Platform API server-side.
 */
export async function POST(req: Request) {
  try {
    const session = await requireSession();
    const parsed = bodySchema.safeParse(await readJson(req));
    if (!parsed.success) throw new ValidationError('piPaymentId is required');

    const resolution = await PiPaymentService.resolveIncomplete(session, parsed.data.piPaymentId);
    return ok({ resolution });
  } catch (err) {
    return fail(err, { route: 'POST /api/payments/pi/incomplete' });
  }
}
