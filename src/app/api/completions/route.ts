import { requireSession } from '@/lib/api/requireSession';
import { fail } from '@/lib/api/respond';
import { validateUpload } from '@/lib/validation/uploadValidation';
import { completionRequestSchema } from '@/types/fields';
import { CompletionService } from '@/lib/services/CompletionService';
import { ValidationError } from '@/lib/errors/AppError';
import { parseJsonField } from '@/lib/api/readJson';
import { putDownload } from '@/lib/downloadStore';

export async function POST(req: Request) {
  try {
    const session = await requireSession();

    const formData = await req.formData();
    const file = formData.get('file');
    const payloadRaw = formData.get('payload');
    if (!(file instanceof File) || typeof payloadRaw !== 'string') {
      throw new ValidationError('A "file" (the normalized PDF) and a "payload" JSON field are required');
    }

    const payload = completionRequestSchema.safeParse(parseJsonField(payloadRaw, 'payload'));
    if (!payload.success) {
      throw new ValidationError('Invalid completion payload: ' + payload.error.issues.map((i) => i.message).join('; '));
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    // The file must be the already-normalized PDF from
    // /api/uploads/convert — re-validated here defensively, since
    // this route trusts nothing about a request it didn't itself
    // produce.
    const validated = validateUpload(file, buffer);
    if (validated.sourceType !== 'pdf') {
      throw new ValidationError('Expected a PDF — convert other file types via /api/uploads/convert first');
    }

    const { finalBytes, revision } = await CompletionService.run({
      userId: session.userId,
      completionId: payload.data.completionId,
      pdfBytes: validated.buffer,
      fields: payload.data.fields,
      paymentId: payload.data.paymentId,
      revisionToken: payload.data.revisionToken,
    });

    const headers: Record<string, string> = {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="signed-document.pdf"',
      'Cache-Control': 'no-store',
    };
    // A short-lived https link to the same PDF, for browsers that can't
    // save a blob: URL (the Pi Browser). See lib/downloadStore.ts.
    const download = putDownload(finalBytes);
    headers['X-Download-Token'] = download.token;
    headers['X-Download-Expires'] = String(Math.floor(download.expiresAt / 1000));
    if (revision) {
      headers['X-Revision-Token'] = revision.token;
      headers['X-Revision-Remaining'] = String(revision.remaining);
      headers['X-Revision-Expires'] = String(revision.expiresAt);
    }

    return new Response(finalBytes, { status: 200, headers });
  } catch (err) {
    return fail(err, { route: 'POST /api/completions' });
  }
}
