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
    ctx.strokeStyle = '#0B0B0C';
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
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    redraw();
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
      ctx.strokeStyle = '#0B0B0C';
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
    <div className="fixed inset-0 z-50 flex flex-col bg-paper">
      <div className="flex h-14 items-center justify-between border-b border-ink/10 px-4">
        <button onClick={onCancel} className="text-sm font-medium text-ink/60">
          Cancel
        </button>
        <span className="text-sm font-medium">Sign</span>
        <button onClick={handleUndo} disabled={!hasStrokes} className="text-sm font-medium text-ink/60 disabled:opacity-30">
          Undo
        </button>
      </div>

      <div className="flex flex-1 items-center justify-center p-4">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className="h-64 w-full touch-none rounded-xl2 border-2 border-dashed border-ink/20 bg-white"
        />
      </div>

      <div className="flex gap-3 border-t border-ink/10 p-4">
        <button
          onClick={handleClear}
          className="h-14 flex-1 rounded-xl2 border border-ink/10 text-base font-medium text-ink"
        >
          Clear
        </button>
        <button
          onClick={handleConfirm}
          disabled={!hasStrokes}
          className="h-14 flex-1 rounded-xl2 bg-accent text-base font-medium text-white disabled:opacity-40"
        >
          Confirm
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
