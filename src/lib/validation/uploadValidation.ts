import { env } from '@/lib/env';
import { ValidationError } from '@/lib/errors/AppError';
import type { UploadSourceType } from '@/types/enums';

export interface ValidatedUpload {
  buffer: Buffer;
  originalFileName: string;
  mimeType: string;
  sourceType: UploadSourceType;
}

const SIGNATURES: Array<{
  sourceType: UploadSourceType;
  extensions: string[];
  mimeTypes: string[];
  matches: (buf: Buffer) => boolean;
}> = [
  {
    sourceType: 'pdf',
    extensions: ['.pdf'],
    mimeTypes: ['application/pdf'],
    matches: (buf) => buf.subarray(0, 5).toString('latin1') === '%PDF-',
  },
  {
    sourceType: 'image',
    extensions: ['.png'],
    mimeTypes: ['image/png'],
    matches: (buf) =>
      buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    sourceType: 'image',
    extensions: ['.jpg', '.jpeg'],
    mimeTypes: ['image/jpeg'],
    matches: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  {
    sourceType: 'docx',
    extensions: ['.docx'],
    mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    // .docx is a zip container, so the magic bytes only confirm
    // "this is a zip" (PK\x03\x04) — not specifically a Word doc.
    // Combined with the required extension + declared MIME type this
    // still rejects a wholesale format spoof; it does not replace
    // malware scanning, which the spec defers to a pre-production step.
    matches: (buf) => buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07),
  },
];

/** Treats every upload as untrusted input: extension, declared MIME type, and file signature must all agree. */
export function validateUpload(file: File, buffer: Buffer): ValidatedUpload {
  const originalFileName = sanitizeDisplayName(file.name);
  const extension = originalFileName.toLowerCase().slice(originalFileName.lastIndexOf('.'));

  if (buffer.length === 0) {
    throw new ValidationError('The uploaded file is empty');
  }
  if (buffer.length > env.MAX_UPLOAD_BYTES) {
    throw new ValidationError(`File exceeds the ${Math.floor(env.MAX_UPLOAD_BYTES / (1024 * 1024))}MB upload limit`);
  }

  const candidate = SIGNATURES.find((sig) => sig.extensions.includes(extension));
  if (!candidate) {
    throw new ValidationError('Supported file types: PDF, JPG, PNG, DOCX');
  }
  if (file.type && !candidate.mimeTypes.includes(file.type)) {
    throw new ValidationError(`The file's content type does not match its ${extension} extension`);
  }
  if (!candidate.matches(buffer)) {
    throw new ValidationError(`The file does not look like a valid ${extension.slice(1).toUpperCase()} file`);
  }

  return {
    buffer,
    originalFileName,
    mimeType: candidate.mimeTypes[0] ?? file.type ?? 'application/octet-stream',
    sourceType: candidate.sourceType,
  };
}

function sanitizeDisplayName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? 'upload';
  // eslint-disable-next-line no-control-regex
  return base.replace(/[\x00-\x1f]/g, '').slice(0, 200);
}
