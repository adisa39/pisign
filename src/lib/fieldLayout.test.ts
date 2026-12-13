import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { fitImage, fitTextSize, textBaselineFromBottom } from './fieldLayout';

describe('fieldLayout', () => {
  it('uses 60% of the box height, capped at 16pt, for short text', () => {
    const measure = () => 1; // tiny text, always fits
    expect(fitTextSize('Hi', 200, 20, measure)).toBeCloseTo(12);
    expect(fitTextSize('Hi', 200, 60, measure)).toBe(16);
  });

  it('shrinks long text so it fits the box width on one line', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const measure = (t: string, size: number) => font.widthOfTextAtSize(t, size);
    const text = 'A rather long full name that would never fit';
    const size = fitTextSize(text, 120, 20, measure);
    expect(size).toBeLessThan(12);
    expect(measure(text, size)).toBeLessThanOrEqual(120 - 4 + 1e-6);
  });

  it('centres the text line vertically', () => {
    expect(textBaselineFromBottom(20, 12)).toBe(4);
  });

  it('fits images to the box keeping their aspect ratio, centred', () => {
    expect(fitImage(200, 50, 100, 100)).toEqual({ x: 0, y: 37.5, width: 100, height: 25 });
    expect(fitImage(10, 10, 100, 40)).toEqual({ x: 30, y: 0, width: 40, height: 40 });
  });
});
