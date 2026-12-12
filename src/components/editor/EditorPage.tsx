'use client';

import { useCallback, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PdfPageCanvas } from './PdfPageCanvas';
import type { EditorField } from '@/lib/editor/types';
import { FIELD_TYPE_LABEL } from '@/lib/editor/types';

interface EditorPageProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number; // 1-indexed
  fields: EditorField[]; // only the fields belonging to this page
  selectedFieldId: string | null;
  onSelectField: (id: string) => void;
  onMoveField: (id: string, x: number, y: number) => void;
  onResizeField: (id: string, width: number, height: number) => void;
}

const MIN_SIZE = 0.02;

export function EditorPage({
  pdfDoc,
  pageNumber,
  fields,
  selectedFieldId,
  onSelectField,
  onMoveField,
  onResizeField,
}: EditorPageProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const startDrag = useCallback(
    (field: EditorField, mode: 'move' | 'resize') => (downEvent: React.PointerEvent) => {
      downEvent.preventDefault();
      downEvent.stopPropagation();
      onSelectField(field.id);

      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const startX = downEvent.clientX;
      const startY = downEvent.clientY;
      const origin = { x: field.x, y: field.y, width: field.width, height: field.height };

      function handleMove(moveEvent: PointerEvent) {
        const dxFrac = (moveEvent.clientX - startX) / rect.width;
        const dyFrac = (moveEvent.clientY - startY) / rect.height;

        if (mode === 'move') {
          const nextX = clamp(origin.x + dxFrac, 0, 1 - origin.width);
          const nextY = clamp(origin.y + dyFrac, 0, 1 - origin.height);
          onMoveField(field.id, nextX, nextY);
        } else {
          const nextWidth = clamp(origin.width + dxFrac, MIN_SIZE, 1 - origin.x);
          const nextHeight = clamp(origin.height + dyFrac, MIN_SIZE, 1 - origin.y);
          onResizeField(field.id, nextWidth, nextHeight);
        }
      }

      function handleUp() {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
      }

      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
    },
    [onSelectField, onMoveField, onResizeField],
  );

  return (
    <div ref={containerRef} className="relative w-full touch-none select-none">
      <PdfPageCanvas pdfDoc={pdfDoc} pageNumber={pageNumber} className="rounded-lg shadow-sm" />

      {fields.map((field) => {
        const isSelected = field.id === selectedFieldId;
        return (
          <div
            key={field.id}
            onPointerDown={startDrag(field, 'move')}
            className={`absolute flex items-center justify-center rounded border-2 text-[10px] font-medium ${
              isSelected ? 'border-accent bg-accent/10' : 'border-accent/40 bg-accent/5'
            }`}
            style={{
              left: `${field.x * 100}%`,
              top: `${field.y * 100}%`,
              width: `${field.width * 100}%`,
              height: `${field.height * 100}%`,
            }}
          >
            <span className="truncate px-1 text-accent/80">
              {field.type === 'checkbox' ? '' : field.label || FIELD_TYPE_LABEL[field.type]}
              {field.required && ' *'}
            </span>
            {isSelected && (
              <div
                onPointerDown={startDrag(field, 'resize')}
                className="absolute -bottom-1.5 -right-1.5 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-white bg-accent"
              />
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
