'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface Point {
  x: number;
  y: number;
}

interface SignaturePadProps {
  onConfirm: (pngDataUrl: string) => void;
  onCancel: () => void;
}

/**
 * Strokes are kept as an array of point-arrays (not just drawn
 * pixels) so Undo can remove exactly one stroke and redraw cleanly,
 * rather than trying to erase pixels.
 */
export function SignaturePad({ onConfirm, onCancel }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Point[][]>([]);
  const currentStrokeRef = useRef<Point[] | null>(null);
  const [hasStrokes, setHasStrokes] = useState(false);

  const getContext = useCallback(() => canvasRef.current?.getContext('2d') ?? null, []);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = getContext();
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.5 * (window.devicePixelRatio || 1);
    ctx.strokeStyle = '#05050D';
    for (const stroke of strokesRef.current) {
      if (stroke.length < 2) continue;
      const [first, ...rest] = stroke;
      if (!first) continue;
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      for (const point of rest) ctx.lineTo(point.x, point.y);
      ctx.stroke();
    }
  }, [getContext]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const fit = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      // Resizing wipes the canvas and the stroke coordinates no longer
      // match, so start fresh rather than show a distorted signature.
      strokesRef.current = [];
      setHasStrokes(false);
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      redraw();
    };
    fit();
    window.addEventListener('orientationchange', fit);
    return () => window.removeEventListener('orientationchange', fit);
  }, [redraw]);

  function toCanvasPoint(e: React.PointerEvent<HTMLCanvasElement>): Point {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    return { x: (e.clientX - rect.left) * dpr, y: (e.clientY - rect.top) * dpr };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    e.preventDefault();
    canvasRef.current?.setPointerCapture(e.pointerId);
    currentStrokeRef.current = [toCanvasPoint(e)];
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!currentStrokeRef.current) return;
    e.preventDefault();
    currentStrokeRef.current.push(toCanvasPoint(e));
    const ctx = getContext();
    const points = currentStrokeRef.current;
    const a = points.at(-2);
    const b = points.at(-1);
    if (ctx && a && b) {
      ctx.lineCap = 'round';
      ctx.lineWidth = 2.5 * (window.devicePixelRatio || 1);
      ctx.strokeStyle = '#05050D';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  function handlePointerUp() {
    if (currentStrokeRef.current && currentStrokeRef.current.length >= 2) {
      strokesRef.current.push(currentStrokeRef.current);
      setHasStrokes(true);
    }
    currentStrokeRef.current = null;
  }

  function handleUndo() {
    strokesRef.current.pop();
    setHasStrokes(strokesRef.current.length > 0);
    redraw();
  }

  function handleClear() {
    strokesRef.current = [];
    setHasStrokes(false);
    redraw();
  }

  function handleConfirm() {
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokes) return;
    onConfirm(cropToStrokes(canvas, strokesRef.current) ?? canvas.toDataURL('image/png'));
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-paper" role="dialog" aria-modal="true" aria-label="Draw your signature">
      <div className="flex h-14 items-center justify-between border-b border-line bg-white px-2">
        <button onClick={onCancel} className="btn-ghost h-10 px-3 text-[15px]">
          Cancel
        </button>
        <span className="text-[15px] font-semibold">Draw your signature</span>
        <button onClick={handleUndo} disabled={!hasStrokes} className="btn-ghost h-10 px-3 text-[15px]">
          Undo
        </button>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-4">
        <div className="relative w-full max-w-2xl">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="h-64 w-full touch-none rounded-xl2 border border-line bg-white shadow-card sm:h-80"
          />
          {/* Signing line — a guide only, not part of the exported image. */}
          <div className="pointer-events-none absolute inset-x-8 bottom-14 border-b border-dashed border-ink/20" />
          {!hasStrokes && (
            <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-[15px] text-ink/35">
              Sign here with your finger
            </p>
          )}
        </div>
        <p className="text-[12px] text-ink/45">Tip: turn your phone sideways for more room.</p>
      </div>

      <div className="pb-safe flex gap-3 border-t border-line bg-white px-4 pt-3">
        <button onClick={handleClear} disabled={!hasStrokes} className="btn-secondary h-14 flex-1">
          Clear
        </button>
        <button onClick={handleConfirm} disabled={!hasStrokes} className="btn-primary h-14 flex-[2]">
          Use signature
        </button>
      </div>
    </div>
  );
}

/**
 * Exports only the inked area (plus a little padding for the stroke
 * width), still with a transparent background. Exporting the whole
 * pad would make PdfService scale a mostly-empty wide image into the
 * field box, leaving the actual signature tiny.
 */
function cropToStrokes(canvas: HTMLCanvasElement, strokes: Point[][]): string | null {
  const points = strokes.flat();
  if (points.length === 0) return null;
  const pad = 6 * (window.devicePixelRatio || 1);
  const minX = Math.max(0, Math.floor(Math.min(...points.map((p) => p.x)) - pad));
  const minY = Math.max(0, Math.floor(Math.min(...points.map((p) => p.y)) - pad));
  const maxX = Math.min(canvas.width, Math.ceil(Math.max(...points.map((p) => p.x)) + pad));
  const maxY = Math.min(canvas.height, Math.ceil(Math.max(...points.map((p) => p.y)) + pad));
  const width = maxX - minX;
  const height = maxY - minY;
  if (width <= 0 || height <= 0) return null;

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(canvas, minX, minY, width, height, 0, 0, width, height);
  return out.toDataURL('image/png');
}
