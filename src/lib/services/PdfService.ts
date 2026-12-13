import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { ValidationError } from '@/lib/errors/AppError';
import type { FieldInput } from '@/types/fields';
import { TEXT_PADDING_PT, fitImage, fitTextSize, textBaselineFromBottom } from '@/lib/fieldLayout';

const SIGNATURE_DATA_URL_PREFIX = 'data:image/png;base64,';

/**
 * Fields are drawn directly onto the page content stream rather than
 * as AcroForm widgets — this is the "manual overlay" path from the
 * spec (AcroForm auto-detection is deferred; see
 * /docs/architecture-decisions.md). Drawing directly is already
 * non-editable, which satisfies "flatten fields where appropriate"
 * for this path: there is no separate flatten step because nothing
 * interactive was ever created.
 */
export const PdfService = {
  async fillAndRender(pdfBytes: Buffer, fields: FieldInput[]): Promise<Buffer> {
    assertRequiredFieldsFilled(fields);

    const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pageCount = doc.getPageCount();

    for (const field of fields) {
      if (field.page >= pageCount) {
        throw new ValidationError(`Field "${field.label}" references page ${field.page + 1}, which doesn't exist`);
      }
      const page = doc.getPage(field.page);
      if (page.getRotation().angle % 360 !== 0) {
        // The editor shows rotated pages upright, but we'd draw in the
        // unrotated coordinate space — fields would land in the wrong
        // place. Refuse clearly rather than produce a wrong document.
        throw new ValidationError(
          `Page ${field.page + 1} is rotated, which isn't supported yet — please re-save the PDF without rotation`,
        );
      }
      // The editor (pdf.js) lays pages out by their CropBox — the
      // visible area — which may be offset from / smaller than the
      // MediaBox. Map normalized coordinates against the same box.
      const crop = page.getCropBox();
      const pageWidth = crop.width;
      const pageHeight = crop.height;

      const boxX = crop.x + field.x * pageWidth;
      const boxWidthPx = field.width * pageWidth;
      const boxHeightPx = field.height * pageHeight;
      // Normalized y is measured from the top; PDF space is measured
      // from the bottom, so flip and account for the box height.
      const boxY = crop.y + pageHeight - field.y * pageHeight - boxHeightPx;

      switch (field.type) {
        case 'text':
        case 'date': {
          const text = String(field.value ?? '');
          assertEncodable(font, text, field.label);
          drawText(page, font, text, boxX, boxY, boxWidthPx, boxHeightPx);
          break;
        }
        case 'checkbox':
          if (field.value === true) drawCheckmark(page, boxX, boxY, boxWidthPx, boxHeightPx);
          break;
        case 'signature':
          if (typeof field.value === 'string' && field.value.startsWith(SIGNATURE_DATA_URL_PREFIX)) {
            await drawSignature(doc, page, field.value, boxX, boxY, boxWidthPx, boxHeightPx);
          }
          break;
      }
    }

    return Buffer.from(await doc.save());
  },
};

function assertRequiredFieldsFilled(fields: FieldInput[]): void {
  const missing = fields.filter((f) => f.required && isEmptyValue(f.value));
  if (missing.length > 0) {
    const labels = missing.map((f) => f.label).join(', ');
    throw new ValidationError(`Missing required field(s): ${labels}`);
  }
}

/**
 * The standard Helvetica font only covers WinAnsi (Western Latin).
 * pdf-lib throws a generic error on anything else (Vietnamese,
 * Cyrillic, CJK, emoji…), which would surface as an opaque 500 —
 * turn it into a clear, actionable message instead.
 * TODO: embed a Unicode font (e.g. Noto Sans via @pdf-lib/fontkit).
 */
function assertEncodable(font: import('pdf-lib').PDFFont, text: string, label: string): void {
  try {
    font.encodeText(text.replace(/\r?\n/g, ' '));
  } catch {
    throw new ValidationError(
      `"${label || 'Text field'}" contains characters that aren't supported yet — please use Latin letters, numbers and common punctuation`,
    );
  }
}

function isEmptyValue(value: FieldInput['value']): boolean {
  if (value === null) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  return false; // booleans (checkboxes) are never "empty" — false is a valid answer
}

function drawText(
  page: import('pdf-lib').PDFPage,
  font: import('pdf-lib').PDFFont,
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  // Same rule as the editor preview (src/lib/fieldLayout.ts): one line,
  // shrunk to fit the box, so the PDF matches what the Pioneer saw.
  const singleLine = text.replace(/\r?\n/g, ' ');
  const fontSize = fitTextSize(singleLine, width, height, (t, size) => font.widthOfTextAtSize(t, size));
  page.drawText(singleLine, {
    x: x + TEXT_PADDING_PT,
    y: y + textBaselineFromBottom(height, fontSize),
    size: fontSize,
    font,
    color: rgb(0.02, 0.02, 0.05),
  });
}

function drawCheckmark(page: import('pdf-lib').PDFPage, x: number, y: number, width: number, height: number): void {
  const size = Math.min(width, height);
  page.drawRectangle({
    x,
    y,
    width: size,
    height: size,
    borderColor: rgb(0.02, 0.02, 0.05),
    borderWidth: 1,
  });
  page.drawLine({
    start: { x: x + size * 0.2, y: y + size * 0.5 },
    end: { x: x + size * 0.45, y: y + size * 0.2 },
    thickness: 1.5,
    color: rgb(0.02, 0.02, 0.05),
  });
  page.drawLine({
    start: { x: x + size * 0.45, y: y + size * 0.2 },
    end: { x: x + size * 0.85, y: y + size * 0.8 },
    thickness: 1.5,
    color: rgb(0.02, 0.02, 0.05),
  });
}

async function drawSignature(
  doc: PDFDocument,
  page: import('pdf-lib').PDFPage,
  dataUrl: string,
  x: number,
  y: number,
  width: number,
  height: number,
): Promise<void> {
  const base64 = dataUrl.slice(SIGNATURE_DATA_URL_PREFIX.length);
  let bytes: Buffer;
  try {
    bytes = Buffer.from(base64, 'base64');
    if (bytes.length === 0) throw new Error('empty');
  } catch {
    throw new ValidationError('Signature image could not be read');
  }

  let image: import('pdf-lib').PDFImage;
  try {
    image = await doc.embedPng(bytes);
  } catch {
    throw new ValidationError('Signature image could not be read');
  }
  // Fit (not just shrink) to the box, exactly like the editor preview.
  const fit = fitImage(image.width, image.height, width, height);
  page.drawImage(image, { x: x + fit.x, y: y + fit.y, width: fit.width, height: fit.height });
}
