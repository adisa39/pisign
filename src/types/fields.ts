import { z } from 'zod';
import { FIELD_TYPES } from './enums';

// Coordinates are normalized 0..1 against page width/height, origin
// top-left (matches how the browser-side canvas editor will report
// them) — PdfService converts to PDF's bottom-left origin internally.
export const fieldInputSchema = z.object({
  page: z.number().int().min(0),
  type: z.enum(FIELD_TYPES),
  label: z.string().min(1).max(200),
  required: z.boolean(),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().min(0).max(1),
  height: z.number().min(0).max(1),
  // text/date: plain string. checkbox: boolean. signature: a
  // "data:image/png;base64,..." data URL, or null until captured.
  value: z.union([z.string(), z.boolean(), z.null()]),
});

export type FieldInput = z.infer<typeof fieldInputSchema>;

export const completionRequestSchema = z.object({
  completionId: z.string().uuid(),
  fields: z.array(fieldInputSchema).max(500),
  paymentId: z.string().optional(),
  revisionToken: z.string().max(2000).optional(),
});
