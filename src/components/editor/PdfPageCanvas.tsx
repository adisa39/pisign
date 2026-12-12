'use client';

import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

interface PdfPageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number; // 1-indexed, matching pdf.js convention
  className?: string;
}

export function PdfPageCanvas({ pdfDoc, pageNumber, className }: PdfPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);
  const renderTaskRef = useRef<ReturnType<import('pdfjs-dist').PDFPageProxy['render']> | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function render() {
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;

      const canvas = canvasRef.current;
      if (!canvas) return;

      const containerWidth = canvas.parentElement?.clientWidth ?? 600;
      const baseViewport = page.getViewport({ scale: 1 });
      const dpr = window.devicePixelRatio || 1;
      const scale = (containerWidth / baseViewport.width) * dpr;
      const viewport = page.getViewport({ scale });

      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = `${containerWidth}px`;
      canvas.style.height = `${containerWidth * (baseViewport.height / baseViewport.width)}px`;

      const context = canvas.getContext('2d');
      if (!context) return;

      // Cancel any in-flight render for a previous page before
      // starting a new one on the same canvas — pdf.js throws if two
      // renders race on the same canvas context.
      renderTaskRef.current?.cancel();
      const task = page.render({ canvasContext: context, viewport });
      renderTaskRef.current = task;
      await task.promise.catch(() => undefined); // swallow "cancelled" rejections from the line above

      if (!cancelled) setAspectRatio(baseViewport.height / baseViewport.width);
    }

    void render();
    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
    };
  }, [pdfDoc, pageNumber]);

  return (
    <div className="relative w-full" style={aspectRatio ? { aspectRatio: `1 / ${aspectRatio}` } : undefined}>
      <canvas ref={canvasRef} className={className} />
    </div>
  );
}
