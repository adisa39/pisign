import { PDFDocument } from 'pdf-lib';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { pathToFileURL } from 'url';
import { ValidationError, UpstreamServiceError } from '@/lib/errors/AppError';
import type { ValidatedUpload } from '@/lib/validation/uploadValidation';

const execFileAsync = promisify(execFile);

export interface ConversionResult {
  pdfBytes: Buffer;
  pageCount: number;
}

/**
 * Converts any accepted upload into a normalized PDF, entirely in
 * memory. Nothing here touches disk or a database — Inkwell never
 * persists document content (see /docs/architecture-decisions.md).
 * The caller is responsible for discarding `pdfBytes` once the
 * response has been sent.
 */
export const UploadConversionService = {
  async toPdf(upload: ValidatedUpload): Promise<ConversionResult> {
    switch (upload.sourceType) {
      case 'pdf':
        return fromPdf(upload.buffer);
      case 'image':
        return fromImage(upload.buffer, upload.mimeType);
      case 'docx':
        return fromDocx(upload.buffer);
    }
  },
};

async function fromPdf(buffer: Buffer): Promise<ConversionResult> {
  try {
    // ignoreEncryption so a legitimately-owned encrypted PDF doesn't
    // hard-fail here; PdfService decides later whether it can still
    // fill/flatten it.
    const doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
    const pageCount = doc.getPageCount();
    if (pageCount === 0) throw new Error('zero pages');
    return { pdfBytes: buffer, pageCount };
  } catch {
    throw new ValidationError('This PDF could not be read — it may be corrupted or unsupported');
  }
}

async function fromImage(buffer: Buffer, mimeType: string): Promise<ConversionResult> {
  try {
    const doc = await PDFDocument.create();
    const image = mimeType === 'image/png' ? await doc.embedPng(buffer) : await doc.embedJpg(buffer);

    // Fit the image to a standard Letter page at 72dpi, centered,
    // rather than making the page an arbitrary size — keeps the
    // downstream field editor's page geometry consistent regardless
    // of upload type.
    const pageWidth = 612;
    const pageHeight = 792;
    const page = doc.addPage([pageWidth, pageHeight]);

    const scale = Math.min(pageWidth / image.width, pageHeight / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    page.drawImage(image, {
      x: (pageWidth - drawWidth) / 2,
      y: (pageHeight - drawHeight) / 2,
      width: drawWidth,
      height: drawHeight,
    });

    const pdfBytes = Buffer.from(await doc.save());
    return { pdfBytes, pageCount: 1 };
  } catch {
    throw new ValidationError('This image could not be processed');
  }
}

/**
 * DOCX → PDF requires an actual layout engine — pdf-lib can't render
 * Word markup. This shells out to a LibreOffice headless install
 * (`soffice --headless --convert-to pdf`), the standard approach for
 * server-side DOCX conversion without a paid API.
 *
 * DEPLOYMENT REQUIREMENT (documented, not yet verified in this
 * sandbox — no network access to install/verify a full LibreOffice
 * build here): the deployment image must have `soffice` on PATH
 * (e.g. `apt-get install libreoffice-writer` on Debian/Ubuntu, or
 * the `libreoffice` layer on your platform of choice). Until that's
 * confirmed in a real environment, this fails loudly rather than
 * silently — see the catch below.
 */
async function fromDocx(buffer: Buffer): Promise<ConversionResult> {
  const os = await import('os');
  const path = await import('path');
  const fs = await import('fs/promises');

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pisign-docx-'));
  const inputPath = path.join(tmpDir, 'input.docx');
  const outputPath = path.join(tmpDir, 'input.pdf');

  try {
    await fs.writeFile(inputPath, buffer);
    // A per-conversion LibreOffice profile: concurrent soffice runs
    // sharing the default profile lock each other and fail, and the
    // default profile dir may not be writable by the container user.
    const profileUrl = pathToFileURL(path.join(tmpDir, 'lo-profile')).href;
    await execFileAsync(
      'soffice',
      [`-env:UserInstallation=${profileUrl}`, '--headless', '--convert-to', 'pdf', '--outdir', tmpDir, inputPath],
      { timeout: 60_000 },
    );
    const pdfBytes = await fs.readFile(outputPath);
    const doc = await PDFDocument.load(pdfBytes);
    return { pdfBytes, pageCount: doc.getPageCount() };
  } catch (err) {
    throw new UpstreamServiceError(
      'DOCX conversion is not available in this environment. ' +
        (err instanceof Error ? err.message : 'The conversion tool failed to run.'),
    );
  } finally {
    // Best-effort cleanup — these are temp files, not our persisted
    // storage; a leftover temp dir on failure is not a privacy leak
    // on its own, but we still don't want to accumulate them.
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
