'use client';

import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { loadPdfJs } from './pdfjs';

interface UsePdfDocumentResult {
  pdfDoc: PDFDocumentProxy | null;
  pageCount: number;
  status: 'loading' | 'ready' | 'error';
  error: string | null;
}

export function usePdfDocument(pdfBytes: ArrayBuffer | null): UsePdfDocumentResult {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [status, setStatus] = useState<UsePdfDocumentResult['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  // pdf.js detaches/transfers the buffer it's given, so each load
  // needs its own copy — this ref just tracks the latest request so
  // a slow, superseded load doesn't clobber a newer one.
  const requestId = useRef(0);

  useEffect(() => {
    if (!pdfBytes) return;
    const thisRequest = ++requestId.current;
    setStatus('loading');
    setError(null);

    loadPdfJs()
      .then((lib) => lib.getDocument({ data: pdfBytes.slice(0) }).promise)
      .then((doc) => {
        if (requestId.current !== thisRequest) return;
        setPdfDoc(doc);
        setStatus('ready');
      })
      .catch((err: unknown) => {
        if (requestId.current !== thisRequest) return;
        setError(err instanceof Error ? err.message : 'Failed to load PDF');
        setStatus('error');
      });
  }, [pdfBytes]);

  return { pdfDoc, pageCount: pdfDoc?.numPages ?? 0, status, error };
}
