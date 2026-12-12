import { describe, expect, it } from 'vitest';
import { PDFDocument, degrees } from 'pdf-lib';
import { PdfService } from './PdfService';
import { ValidationError } from '@/lib/errors/AppError';
import type { FieldInput } from '@/types/fields';

async function makePdf(opts: { rotate?: number; crop?: [number, number, number, number] } = {}): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  if (opts.rotate) page.setRotation(degrees(opts.rotate));
  if (opts.crop) page.setCropBox(...opts.crop);
  return Buffer.from(await doc.save());
}

function textField(overrides: Partial<FieldInput> = {}): FieldInput {
  return {
    page: 0,
    type: 'text',
    label: 'Name',
    required: true,
    x: 0.1,
    y: 0.1,
    width: 0.3,
    height: 0.04,
    value: 'Ada Lovelace',
    ...overrides,
  };
}

// 1×1 transparent PNG
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

describe('PdfService.fillAndRender', () => {
  it('fills text, checkbox and signature fields into a valid PDF', async () => {
    const out = await PdfService.fillAndRender(await makePdf(), [
      textField(),
      textField({ type: 'checkbox', label: 'Agree', value: true }),
      textField({ type: 'signature', label: 'Signature', value: TINY_PNG }),
    ]);
    const reloaded = await PDFDocument.load(out);
    expect(reloaded.getPageCount()).toBe(1);
  });

  it('works on pages whose CropBox is offset from the MediaBox', async () => {
    const out = await PdfService.fillAndRender(await makePdf({ crop: [50, 50, 500, 600] }), [textField()]);
    expect(out.length).toBeGreaterThan(0);
  });

  it('rejects missing required fields before rendering', async () => {
    await expect(PdfService.fillAndRender(await makePdf(), [textField({ value: '  ' })])).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it('turns unsupported characters into a clear validation error, not a 500', async () => {
    await expect(
      PdfService.fillAndRender(await makePdf(), [textField({ value: 'Nguyễn Văn An' })]),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('refuses rotated pages instead of misplacing fields', async () => {
    await expect(PdfService.fillAndRender(await makePdf({ rotate: 90 }), [textField()])).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it('rejects a corrupt signature image with a validation error', async () => {
    await expect(
      PdfService.fillAndRender(await makePdf(), [
        textField({ type: 'signature', value: 'data:image/png;base64,bm90LWEtcG5n' }),
      ]),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
