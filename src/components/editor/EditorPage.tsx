'use client';

import { useCallback, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PdfPageCanvas, type PageSizePt } from './PdfPageCanvas';
import { FieldPreview } from './FieldPreview';
import type { EditorField } from '@/lib/editor/types';
import { FIELD_TYPE_LABEL, isEmptyValue } from '@/lib/editor/types';

interface EditorPageProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number; // 1-indexed
  fields: EditorField[]; // only the fields belonging to this page
  selectedFieldId: string | null;
  onSelectField: (id: string | null) => void;
  onOpenField: (id: string) => void;
  onMoveField: (id: string, x: number, y: number) => void;
  onResizeField: (id: string, width: number, height: number) => void;
}

const MIN_SIZE = 0.015;
const TAP_SLOP_PX = 6;

/**
 * The page with its fields drawn on it. Fields show their real content
 * (FieldPreview renders exactly what goes into the PDF), not a coloured
 * box: an empty field is a faint dashed outline with a hint, a filled one
 * is just its ink, and only the selected field gets a frame and handle.
 * Dashes, hints and frames are editor-only and never printed.
 */
export function EditorPage({
  pdfDoc,
  pageNumber,
  fields,
  selectedFieldId,
  onSelectField,
  onOpenField,
  onMoveField,
  onResizeField,
}: EditorPageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pageSize, setPageSize] = useState<PageSizePt | null>(null);

  const startDrag = useCallback(
    (field: EditorField, mode: 'move' | 'resize') => (downEvent: React.PointerEvent) => {
      downEvent.preventDefault();
      downEvent.stopPropagation();
      const wasSelected = field.id === selectedFieldId;
      onSelectField(field.id);

      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const startX = downEvent.clientX;
      const startY = downEvent.clientY;
      const origin = { x: field.x, y: field.y, width: field.width, height: field.height };
      let moved = false;

      function handleMove(moveEvent: PointerEvent) {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < TAP_SLOP_PX) return;
        moved = true;
        const dxFrac = dx / rect.width;
        const dyFrac = dy / rect.height;
        if (mode === 'move') {
          onMoveField(field.id, clamp(origin.x + dxFrac, 0, 1 - origin.width), clamp(origin.y + dyFrac, 0, 1 - origin.height));
        } else {
          onResizeField(
            field.id,
            clamp(origin.width + dxFrac, MIN_SIZE, 1 - origin.x),
            clamp(origin.height + dyFrac, MIN_SIZE, 1 - origin.y),
          );
        }
      }

      function handleUp() {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleUp);
        // A tap (no drag) on an already-selected field opens its editor.
        if (!moved && mode === 'move' && wasSelected) onOpenField(field.id);
      }

      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleUp);
    },
    [selectedFieldId, onSelectField, onOpenField, onMoveField, onResizeField],
  );

  return (
    <div
      ref={containerRef}
      className="relative w-full touch-none select-none overflow-hidden rounded-md shadow-card ring-1 ring-ink/5"
      onPointerDown={() => onSelectField(null)}
    >
      <PdfPageCanvas pdfDoc={pdfDoc} pageNumber={pageNumber} onPageSize={setPageSize} />

      {pageSize &&
        fields.map((field) => {
          const isSelected = field.id === selectedFieldId;
          const empty = isEmptyValue(field.value) || (field.type === 'checkbox' && field.value !== true);
          return (
            <div
              key={field.id}
              onPointerDown={startDrag(field, 'move')}
              className={`absolute cursor-move rounded-[2px] ${
                isSelected
                  ? 'outline outline-2 outline-offset-1 outline-brand'
                  : empty
                    ? 'outline-dashed outline-1 outline-brand/60'
                    : 'hover:outline-dashed hover:outline-1 hover:outline-ink/25'
              } ${empty ? 'bg-brand/[0.06]' : ''}`}
              style={{
                left: `${field.x * 100}%`,
                top: `${field.y * 100}%`,
                width: `${field.width * 100}%`,
                height: `${field.height * 100}%`,
              }}
            >
              {/* Invisible, larger touch target: small fields are hard to hit with a finger. */}
              <span className="absolute -inset-x-2 -inset-y-3" aria-hidden />
              <FieldPreview field={field} boxWidthPt={field.width * pageSize.width} boxHeightPt={field.height * pageSize.height} />

              {empty && field.type !== 'checkbox' && (
                <span className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-nowrap px-1 text-[clamp(8px,1.6vw,12px)] font-medium text-brand/80">
                  {field.label || FIELD_TYPE_LABEL[field.type]}
                  {field.required && <span className="text-danger">&nbsp;*</span>}
                </span>
              )}

              {isSelected && (
                // Big invisible touch target around a small visible handle.
                <div
                  onPointerDown={startDrag(field, 'resize')}
                  className="absolute -bottom-4 -right-4 flex h-8 w-8 cursor-nwse-resize items-center justify-center"
                  aria-label="Resize field"
                >
                  <span className="h-3.5 w-3.5 rounded-full border-2 border-white bg-brand shadow" />
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
