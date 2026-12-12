import { z } from 'zod';
import { requireSession } from '@/lib/api/requireSession';
import { ok, fail } from '@/lib/api/respond';
import { PiPaymentService } from '@/lib/services/PiPaymentService';
import { AuditService } from '@/lib/services/AuditService';
import { ValidationError } from '@/lib/errors/AppError';
import { readJson } from '@/lib/api/readJson';

const bodySchema = z.object({ completionId: z.string().uuid() });

/**
 * No Payment row is created here — a Pi payment doesn't exist yet at
 * this point (the client creates it via `Pi.createPayment` using the
 * price this returns). The Payment row is first written in
 * PiPaymentService.approve, once a real piPaymentId exists.
 */
export async function POST(req: Request) {
  try {
    const session = await requireSession();
    const parsed = bodySchema.safeParse(await readJson(req));
    if (!parsed.success) throw new ValidationError('completionId (uuid) is required');

    const price = PiPaymentService.getAuthorizedPrice();
    await AuditService.record({
      userId: session.userId,
      completionId: parsed.data.completionId,
      event: 'payment.created',
      metadata: { ...price },
    });

    return ok(price);
  } catch (err) {
    return fail(err, { route: 'POST /api/payments/pi/create' });
  }
}
