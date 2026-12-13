'use client';

import { useEffect, useState } from 'react';
import type { EditorField } from '@/lib/editor/types';
import { TEXT_COLOR, TEXT_FONT_STACK, TEXT_PADDING_PT, fitImage, fitTextSize, textBaselineFromBottom } from '@/lib/fieldLayout';

let measureCtx: CanvasRenderingContext2D | null = null;
function measureText(text: string, size: number): number {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * size * 0.5;
  measureCtx.font = `100px ${TEXT_FONT_STACK}`;
  return (measureCtx.measureText(text).width * size) / 100;
}

/**
 * Draws a field's value exactly as PdfService will draw it into the PDF
 * — same font size rule, baseline, checkmark geometry and signature fit
 * (see src/lib/fieldLayout.ts). The SVG's coordinate system is the
 * field box in PDF points, so the page's on-screen zoom doesn't matter.
 */
export function FieldPreview({ field, boxWidthPt, boxHeightPt }: { field: EditorField; boxWidthPt: number; boxHeightPt: number }) {
  const w = Math.max(boxWidthPt, 0.01);
  const h = Math.max(boxHeightPt, 0.01);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      {(field.type === 'text' || field.type === 'date') && typeof field.value === 'string' && field.value.trim() && (
        <TextValue text={field.value.replace(/\r?\n/g, ' ')} w={w} h={h} />
      )}
      {field.type === 'checkbox' && field.value === true && <Checkmark w={w} h={h} />}
      {field.type === 'signature' && typeof field.value === 'string' && field.value && (
        <SignatureImage src={field.value} w={w} h={h} />
      )}
    </svg>
  );
}

function TextValue({ text, w, h }: { text: string; w: number; h: number }) {
  const size = fitTextSize(text, w, h, measureText);
  // SVG y is the baseline measured from the top.
  const baselineY = h - textBaselineFromBottom(h, size);
  return (
    <text x={TEXT_PADDING_PT} y={baselineY} fontSize={size} fontFamily={TEXT_FONT_STACK} fill={TEXT_COLOR} xmlSpace="preserve">
      {text}
    </text>
  );
}

/** Mirrors drawCheckmark in PdfService (which uses a bottom-left origin). */
function Checkmark({ w, h }: { w: number; h: number }) {
  const s = Math.min(w, h);
  const top = h - s; // the PDF square sits on the box's bottom-left corner
  const p = (fx: number, fy: number) => `${fx * s},${top + (s - fy * s)}`;
  return (
    <g fill="none" stroke={TEXT_COLOR}>
      <rect x={0} y={top} width={s} height={s} strokeWidth={1} />
      <polyline points={`${p(0.2, 0.5)} ${p(0.45, 0.2)} ${p(0.85, 0.8)}`} strokeWidth={1.5} />
    </g>
  );
}

function SignatureImage({ src, w, h }: { src: string; w: number; h: number }) {
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setNatural({ w: img.naturalWidth, h: img.naturalHeight });
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);
  if (!natural) return null;
  const fit = fitImage(natural.w, natural.h, w, h);
  return <image href={src} x={fit.x} y={fit.y} width={fit.width} height={fit.height} preserveAspectRatio="none" />;
}
