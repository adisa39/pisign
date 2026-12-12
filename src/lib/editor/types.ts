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
  text: { width: 0.32, height: 0.035 },
  date: { width: 0.22, height: 0.035 },
  checkbox: { width: 0.035, height: 0.035 },
  signature: { width: 0.32, height: 0.08 },
};

export const FIELD_TYPE_LABEL: Record<FieldType, string> = {
  text: 'Text',
  date: 'Date',
  checkbox: 'Checkbox',
  signature: 'Signature',
};
