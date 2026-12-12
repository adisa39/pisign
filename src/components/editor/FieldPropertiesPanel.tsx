'use client';

import type { EditorField } from '@/lib/editor/types';

interface FieldPropertiesPanelProps {
  field: EditorField;
  onChange: (patch: Partial<Pick<EditorField, 'label' | 'required' | 'value'>>) => void;
  onDelete: () => void;
  onOpenSignaturePad: () => void;
}

export function FieldPropertiesPanel({ field, onChange, onDelete, onOpenSignaturePad }: FieldPropertiesPanelProps) {
  return (
    <div className="border-t border-ink/10 bg-white p-4">
      <div className="flex items-center justify-between">
        <input
          value={field.label}
          onChange={(e) => onChange({ label: e.target.value })}
          placeholder="Field label"
          className="flex-1 border-b border-ink/10 pb-1 text-sm font-medium outline-none focus:border-accent"
        />
        <button onClick={onDelete} className="ml-4 text-sm font-medium text-red-600">
          Delete
        </button>
      </div>

      <label className="mt-3 flex items-center gap-2 text-sm text-ink/70">
        <input
          type="checkbox"
          checked={field.required}
          onChange={(e) => onChange({ required: e.target.checked })}
          className="h-4 w-4"
        />
        Required
      </label>

      <div className="mt-3">
        {field.type === 'text' && (
          <input
            value={typeof field.value === 'string' ? field.value : ''}
            onChange={(e) => onChange({ value: e.target.value })}
            placeholder="Value"
            className="h-11 w-full rounded-lg border border-ink/10 px-3 text-sm outline-none focus:border-accent"
          />
        )}
        {field.type === 'date' && (
          <input
            type="date"
            value={typeof field.value === 'string' ? field.value : ''}
            onChange={(e) => onChange({ value: e.target.value })}
            className="h-11 w-full rounded-lg border border-ink/10 px-3 text-sm outline-none focus:border-accent"
          />
        )}
        {field.type === 'checkbox' && (
          <button
            onClick={() => onChange({ value: field.value !== true })}
            className={`h-11 w-full rounded-lg border text-sm font-medium ${
              field.value === true ? 'border-accent bg-accent/10 text-accent' : 'border-ink/10 text-ink/60'
            }`}
          >
            {field.value === true ? 'Checked' : 'Tap to check'}
          </button>
        )}
        {field.type === 'signature' && (
          <button
            onClick={onOpenSignaturePad}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-ink/10 text-sm font-medium text-ink/70"
          >
            {typeof field.value === 'string' && field.value ? (
              // eslint-disable-next-line @next/next/no-img-element -- data: URL, next/image can't optimize this anyway
              <img src={field.value} alt="Signature preview" className="h-8" />
            ) : (
              'Add signature'
            )}
          </button>
        )}
      </div>
    </div>
  );
}
