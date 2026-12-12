import { requireSession } from '@/lib/api/requireSession';
import { fail } from '@/lib/api/respond';
import { validateUpload } from '@/lib/validation/uploadValidation';
import { UploadConversionService } from '@/lib/services/UploadConversionService';
import { AuditService } from '@/lib/services/AuditService';
import { sha256Hex } from '@/lib/crypto/hash';
import { ValidationError } from '@/lib/errors/AppError';

/**
 * Nothing this route touches is written to disk or a database. The
 * response IS the normalized PDF — the client holds it from here
 * (in memory / IndexedDB) for the rest of the editing session. See
 * /docs/architecture-decisions.md.
 */
export async function POST(req: Request) {
  try {
    const session = await requireSession();

    const formData = await req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      throw new ValidationError('A "file" field is required');
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const validated = validateUpload(file, buffer);
    const { pdfBytes, pageCount } = await UploadConversionService.toPdf(validated);

    await AuditService.record({
      userId: session.userId,
      event: 'upload.converted',
      metadata: { sourceType: validated.sourceType, pageCount, sha256: sha256Hex(pdfBytes) },
    });

    return new Response(pdfBytes, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'X-Page-Count': String(pageCount),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return fail(err, { route: 'POST /api/uploads/convert' });
  }
}
