import type { FieldType } from '@/types/enums';

export interface EditorField {
  id: string; // client-only, for React keys and drag/select state — not required by the server schema
  page: number; // 0-indexed
  type: FieldType;
  label: string;
  required: boolean;
  x: number; // normalized 0..1, origin top-left
  y: number;
  width: number;
  height: number;
  value: string | boolean | null;
}

export const DEFAULT_FIELD_SIZE: Record<FieldType, { width: number; height: number }> = {
  text: { width: 0.36, height: 0.03 },
  date: { width: 0.2, height: 0.03 },
  checkbox: { width: 0.03, height: 0.022 },
  signature: { width: 0.32, height: 0.07 },
};

export const FIELD_TYPE_LABEL: Record<FieldType, string> = {
  text: 'Text',
  date: 'Date',
  checkbox: 'Checkbox',
  signature: 'Signature',
};

export function isEmptyValue(value: EditorField['value']): boolean {
  if (value === null) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  return false; // false is a valid checkbox answer
}
