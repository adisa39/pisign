import { z } from 'zod';
import { requireSession } from '@/lib/api/requireSession';
import { ok, fail } from '@/lib/api/respond';
import { PiPaymentService } from '@/lib/services/PiPaymentService';
import { ValidationError } from '@/lib/errors/AppError';
import { readJson } from '@/lib/api/readJson';

const bodySchema = z.object({ piPaymentId: z.string().min(1) });

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    const parsed = bodySchema.safeParse(await readJson(req));
    if (!parsed.success) throw new ValidationError('piPaymentId is required');

    await PiPaymentService.cancel(session, parsed.data.piPaymentId);
    return ok({ cancelled: true });
  } catch (err) {
    return fail(err, { route: 'POST /api/payments/pi/cancel' });
  }
}
