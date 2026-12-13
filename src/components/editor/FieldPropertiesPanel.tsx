'use client';

import { useState } from 'react';
import type { EditorField } from '@/lib/editor/types';
import { FIELD_TYPE_LABEL } from '@/lib/editor/types';
import { IconCheck, IconPen, IconTrash } from '@/components/ui/Icons';

interface FieldPropertiesPanelProps {
  field: EditorField;
  onChange: (patch: Partial<Pick<EditorField, 'label' | 'required' | 'value'>>) => void;
  onDelete: () => void;
  onDone: () => void;
  onOpenSignaturePad: () => void;
}

/**
 * Docked under the page (not a modal) so the Pioneer watches the value
 * appear on the document while typing — and, on phones, it rides up
 * with the keyboard.
 */
export function FieldPropertiesPanel({ field, onChange, onDelete, onDone, onOpenSignaturePad }: FieldPropertiesPanelProps) {
  const [showOptions, setShowOptions] = useState(false);
  const title = field.label || FIELD_TYPE_LABEL[field.type];

  return (
    <div className="pb-safe border-t border-line bg-white px-4 pt-3 shadow-sheet">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 truncate text-[13px] font-semibold uppercase tracking-wide text-ink/50">
            {title}
            {field.required && <span className="text-danger"> *</span>}
          </p>
          <button onClick={() => setShowOptions((v) => !v)} className="shrink-0 text-[13px] font-medium text-brand">
            {showOptions ? 'Hide options' : 'Options'}
          </button>
        </div>

        <div className="mt-2">
          {field.type === 'text' && (
            <input
              autoFocus
              value={typeof field.value === 'string' ? field.value : ''}
              onChange={(e) => onChange({ value: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && onDone()}
              placeholder="Type here"
              enterKeyHint="done"
              className="input"
            />
          )}
          {field.type === 'date' && (
            <input
              type="date"
              value={typeof field.value === 'string' ? field.value : ''}
              onChange={(e) => onChange({ value: e.target.value })}
              className="input"
            />
          )}
          {field.type === 'checkbox' && (
            <button
              onClick={() => onChange({ value: field.value !== true })}
              className={`flex h-12 w-full items-center gap-3 rounded-xl border px-3.5 text-[15px] font-medium transition ${
                field.value === true ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line text-ink/70'
              }`}
            >
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-md border-2 ${
                  field.value === true ? 'border-brand bg-brand text-white' : 'border-ink/25'
                }`}
              >
                {field.value === true && <IconCheck className="h-4 w-4" />}
              </span>
              {field.value === true ? 'Ticked' : 'Tap to tick'}
            </button>
          )}
          {field.type === 'signature' && (
            <button onClick={onOpenSignaturePad} className="btn-secondary h-14 w-full">
              {typeof field.value === 'string' && field.value ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element -- data: URL */}
                  <img src={field.value} alt="Your signature" className="h-9 max-w-[60%] object-contain" />
                  <span className="text-[13px] text-ink/50">Tap to redraw</span>
                </>
              ) : (
                <>
                  <IconPen /> Draw signature
                </>
              )}
            </button>
          )}
        </div>

        {showOptions && (
          <div className="mt-3 space-y-3 rounded-xl bg-paper p-3">
            <label className="block">
              <span className="text-[12px] font-medium text-ink/55">Field name (only you see this)</span>
              <input
                value={field.label}
                onChange={(e) => onChange({ label: e.target.value })}
                placeholder={FIELD_TYPE_LABEL[field.type]}
                className="input mt-1 h-11"
              />
            </label>
            <label className="flex items-center justify-between text-[14px] font-medium">
              Required before finishing
              <input
                type="checkbox"
                checked={field.required}
                onChange={(e) => onChange({ required: e.target.checked })}
                className="h-5 w-5 accent-brand"
              />
            </label>
          </div>
        )}

        <div className="mt-3 flex gap-2">
          <button onClick={onDelete} className="btn-ghost h-11 px-3 text-danger" aria-label="Delete field">
            <IconTrash /> Delete
          </button>
          <button onClick={onDone} className="btn-primary ml-auto h-11 px-6">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
