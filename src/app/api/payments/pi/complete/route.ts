import { z } from 'zod';
import { requireSession } from '@/lib/api/requireSession';
import { ok, fail } from '@/lib/api/respond';
import { PiPaymentService } from '@/lib/services/PiPaymentService';
import { ValidationError } from '@/lib/errors/AppError';
import { readJson } from '@/lib/api/readJson';
import { clearPendingHandoff } from '@/lib/payHandoff';

const bodySchema = z.object({
  piPaymentId: z.string().min(1),
  txid: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    const parsed = bodySchema.safeParse(await readJson(req));
    if (!parsed.success) throw new ValidationError('piPaymentId and txid are required');

    await PiPaymentService.complete(session, parsed.data.piPaymentId, parsed.data.txid);
    // Any "pay for the document in your browser" reminder is now done.
    clearPendingHandoff(session.userId);
    return ok({ completed: true });
  } catch (err) {
    return fail(err, { route: 'POST /api/payments/pi/complete' });
  }
}
