import { z } from 'zod';
import { requireSession } from '@/lib/api/requireSession';
import { ok, fail } from '@/lib/api/respond';
import { PiPaymentService } from '@/lib/services/PiPaymentService';
import { ValidationError } from '@/lib/errors/AppError';
import { readJson } from '@/lib/api/readJson';

const bodySchema = z.object({
  completionId: z.string().uuid(),
  piPaymentId: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    const parsed = bodySchema.safeParse(await readJson(req));
    if (!parsed.success) throw new ValidationError('completionId and piPaymentId are required');

    await PiPaymentService.approve(session, parsed.data.completionId, parsed.data.piPaymentId);
    return ok({ approved: true });
  } catch (err) {
    return fail(err, { route: 'POST /api/payments/pi/approve' });
  }
}
