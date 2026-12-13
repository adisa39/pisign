/**
 * How a field's value is laid out inside its box — shared by the
 * editor preview (browser) and PdfService (server), so what the
 * Pioneer sees on the page is what ends up in the PDF.
 *
 * All sizes are in PDF points of the page's visible area (CropBox).
 */

export const TEXT_PADDING_PT = 2;
const MAX_FONT_PT = 16;
const MIN_FONT_PT = 4;
export const TEXT_COLOR = '#05050D'; // matches rgb(0.02, 0.02, 0.05) in PdfService
export const TEXT_FONT_STACK = 'Helvetica, Arial, sans-serif'; // Arial is metric-compatible with Helvetica

/** Width of `text` at font size `size`, in the same unit as `size`. */
export type MeasureText = (text: string, size: number) => number;

/**
 * One line, never wrapped: 60% of the box height (capped at 16pt), then
 * shrunk so the text fits the box width.
 */
export function fitTextSize(text: string, boxWidth: number, boxHeight: number, measure: MeasureText): number {
  let size = Math.min(MAX_FONT_PT, boxHeight * 0.6);
  const available = Math.max(0, boxWidth - TEXT_PADDING_PT * 2);
  if (text && size > 0) {
    const width = measure(text, size);
    if (width > available && width > 0) size = (size * available) / width;
  }
  return Math.max(MIN_FONT_PT, Math.min(size, boxHeight));
}

/** Text baseline, measured up from the bottom edge of the box. */
export function textBaselineFromBottom(boxHeight: number, fontSize: number): number {
  return (boxHeight - fontSize) / 2;
}

/** Signature images are scaled to fit the box (keeping aspect) and centred. */
export function fitImage(imgW: number, imgH: number, boxW: number, boxH: number) {
  const scale = Math.min(boxW / imgW, boxH / imgH);
  const w = imgW * scale;
  const h = imgH * scale;
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, width: w, height: h };
}
