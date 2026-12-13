'use client';

import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

export interface PageSizePt {
  width: number;
  height: number;
}

interface PdfPageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number; // 1-indexed, matching pdf.js convention
  className?: string;
  /** Page size in PDF points (the visible CropBox), once known. */
  onPageSize?: (size: PageSizePt) => void;
}

/**
 * Renders one page at the container's width (sharp on high-DPI
 * screens) and re-renders when that width changes — e.g. rotating the
 * phone — so the page and the field overlay always line up.
 */
export function PdfPageCanvas({ pdfDoc, pageNumber, className, onPageSize }: PdfPageCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState<PDFPageProxy | null>(null);
  const [width, setWidth] = useState(0);
  const renderTaskRef = useRef<ReturnType<PDFPageProxy['render']> | null>(null);
  const onPageSizeRef = useRef(onPageSize);
  onPageSizeRef.current = onPageSize;

  useEffect(() => {
    let cancelled = false;
    setPage(null);
    void pdfDoc.getPage(pageNumber).then((p) => {
      if (cancelled) return;
      const vp = p.getViewport({ scale: 1 });
      onPageSizeRef.current?.({ width: vp.width, height: vp.height });
      setPage(p);
    });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const next = Math.round(entries[0]?.contentRect.width ?? 0);
      setWidth((prev) => (Math.abs(prev - next) > 1 ? next : prev));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!page || !canvas || width <= 0) return;
    const base = page.getViewport({ scale: 1 });
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const viewport = page.getViewport({ scale: (width / base.width) * dpr });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const context = canvas.getContext('2d');
    if (!context) return;

    // pdf.js throws if two renders race on one canvas — cancel the old one.
    renderTaskRef.current?.cancel();
    const task = page.render({ canvasContext: context, viewport });
    renderTaskRef.current = task;
    task.promise.catch(() => undefined); // "cancelled" rejections are expected
    return () => task.cancel();
  }, [page, width]);

  const aspect = page ? page.getViewport({ scale: 1 }).height / page.getViewport({ scale: 1 }).width : 1.414;

  return (
    <div ref={wrapperRef} className="relative w-full" style={{ aspectRatio: `1 / ${aspect}` }}>
      <canvas ref={canvasRef} className={`absolute inset-0 h-full w-full bg-white ${className ?? ''}`} />
    </div>
  );
}
