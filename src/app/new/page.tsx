'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePdfDocument } from '@/lib/editor/usePdfDocument';
import { EditorPage } from '@/components/editor/EditorPage';
import { SignaturePad } from '@/components/editor/SignaturePad';
import { FieldPropertiesPanel } from '@/components/editor/FieldPropertiesPanel';
import { DEFAULT_FIELD_SIZE, type EditorField } from '@/lib/editor/types';
import type { FieldType } from '@/types/enums';
import { runPiPayment } from '@/lib/pi/runPiPayment';
import { apiFetch } from '@/lib/api/apiFetch';

type Step = 'upload' | 'editor' | 'review';

interface Entitlement {
  requiresPayment: boolean;
  freeCompletionsRemaining: number;
  unusedPaymentId: string | null;
  priceAmount: number;
  priceCurrency: string;
}

export default function NewDocumentPage() {
  const [step, setStep] = useState<Step>('upload');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [pdfBytes, setPdfBytes] = useState<ArrayBuffer | null>(null);
  const [sourcePdfBytes, setSourcePdfBytes] = useState<ArrayBuffer | null>(null); // kept separate from pdfDoc's transferred copy
  const { pdfDoc, pageCount, status: pdfStatus, error: pdfError } = usePdfDocument(pdfBytes);

  const [fields, setFields] = useState<EditorField[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [signaturePadTargetId, setSignaturePadTargetId] = useState<string | null>(null);
  const [showAddField, setShowAddField] = useState(false);
  const [showMore, setShowMore] = useState(false);

  const completionIdRef = useRef<string>('');
  if (!completionIdRef.current) completionIdRef.current = crypto.randomUUID();
  // A payment that completed but hasn't produced a document yet (e.g.
  // generation failed on a field the Pioneer then fixed). Reused on the
  // next attempt so they are never charged twice for one document.
  const paidPaymentIdRef = useRef<string | null>(null);
  // The finished PDF stays in this tab's memory (never on our server),
  // so "Download again" works without regenerating or paying again.
  const [resultUrl, setResultUrl] = useState<string | null>(null);

  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [finishStage, setFinishStage] = useState<'idle' | 'paying' | 'generating' | 'done'>('idle');

  const selectedField = fields.find((f) => f.id === selectedFieldId) ?? null;
  const fieldsOnCurrentPage = useMemo(() => fields.filter((f) => f.page === currentPage - 1), [fields, currentPage]);
  const missingRequired = useMemo(() => fields.filter((f) => f.required && isEmptyValue(f.value)), [fields]);

  async function handleFileChosen(file: File) {
    setUploadError(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiFetch('/api/uploads/convert', { method: 'POST', body: formData });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: { message: string } } | null;
        throw new Error(json?.error?.message ?? 'Upload failed');
      }
      const buf = await res.arrayBuffer();
      setSourcePdfBytes(buf.slice(0));
      setPdfBytes(buf);
      setStep('editor');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  const addField = useCallback(
    (type: FieldType) => {
      const size = DEFAULT_FIELD_SIZE[type];
      const newField: EditorField = {
        id: crypto.randomUUID(),
        page: currentPage - 1,
        type,
        label: type === 'signature' ? 'Signature' : '',
        required: type !== 'checkbox',
        x: (1 - size.width) / 2,
        y: 0.45,
        width: size.width,
        height: size.height,
        value: type === 'checkbox' ? false : null,
      };
      setFields((prev) => [...prev, newField]);
      setSelectedFieldId(newField.id);
      setShowAddField(false);
      return newField;
    },
    [currentPage],
  );

  function updateField(id: string, patch: Partial<EditorField>) {
    setFields((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }

  function deleteField(id: string) {
    setFields((prev) => prev.filter((f) => f.id !== id));
    setSelectedFieldId(null);
  }

  function handleSignatureShortcut() {
    const field = addField('signature');
    setSignaturePadTargetId(field.id);
  }

  function handleSignatureConfirm(pngDataUrl: string) {
    if (signaturePadTargetId) updateField(signaturePadTargetId, { value: pngDataUrl });
    setSignaturePadTargetId(null);
  }

  async function enterReview() {
    setStep('review');
    setReviewError(null);
    try {
      const res = await apiFetch('/api/usage/entitlement');
      const json = (await res.json()) as { ok: boolean; data?: Entitlement; error?: { message: string } };
      if (!res.ok || !json.ok || !json.data) {
        throw new Error(
          res.status === 401 ? 'Your session expired — go back to the start and sign in with Pi again.' : json.error?.message,
        );
      }
      setEntitlement(json.data);
    } catch (err) {
      setReviewError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not check your completion status. Go back to editing and tap Finish again.',
      );
    }
  }

  function triggerDownload(url: string) {
    const a = document.createElement('a');
    a.href = url;
    a.download = 'signed-document.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function handleFinish() {
    if (!sourcePdfBytes || missingRequired.length > 0 || finishing) return;
    setFinishing(true);
    setReviewError(null);

    try {
      // Prefer, in order: a payment already made in this session, a
      // paid-but-unused payment the server knows about, then a new one.
      let paymentId: string | undefined = paidPaymentIdRef.current ?? entitlement?.unusedPaymentId ?? undefined;

      if (!paymentId && entitlement?.requiresPayment) {
        setFinishStage('paying');
        const result = await runPiPayment(
          completionIdRef.current,
          entitlement.priceAmount,
          'PiSign — document completion',
        );
        paymentId = result.piPaymentId;
        paidPaymentIdRef.current = paymentId;
      }

      setFinishStage('generating');
      const formData = new FormData();
      formData.append('file', new Blob([sourcePdfBytes], { type: 'application/pdf' }), 'document.pdf');
      formData.append(
        'payload',
        JSON.stringify({
          completionId: completionIdRef.current,
          fields: fields.map(({ id: _id, ...rest }) => rest),
          ...(paymentId ? { paymentId } : {}),
        }),
      );

      const res = await apiFetch('/api/completions', { method: 'POST', body: formData });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: { message: string } } | null;
        throw new Error(json?.error?.message ?? 'Could not generate the final document');
      }

      const blob = await res.blob();
      paidPaymentIdRef.current = null; // consumed by this completion
      // Not revoked right after click(): some browsers cancel a download
      // whose blob URL is revoked synchronously, and we keep it for
      // "Download again" anyway.
      const url = URL.createObjectURL(blob);
      setResultUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return url;
      });
      triggerDownload(url);

      setFinishStage('done');
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Something went wrong');
      setFinishStage('idle');
    } finally {
      setFinishing(false);
    }
  }

  // ── Upload step ──────────────────────────────────────────────────
  if (step === 'upload') {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
        <Link href="/" className="mb-8 text-sm text-ink/50">
          ← Back
        </Link>
        <h1 className="text-2xl font-semibold text-ink">Choose a document</h1>
        <p className="mt-2 text-sm text-ink/60">PDF, JPG, PNG, or DOCX. Nothing is stored on our servers.</p>

        <label className="mt-8 flex h-40 w-full cursor-pointer flex-col items-center justify-center rounded-xl2 border-2 border-dashed border-ink/20 text-center">
          <span className="text-sm font-medium text-ink/70">
            {uploading ? 'Processing…' : 'Tap to choose a file'}
          </span>
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.docx"
            className="hidden"
            disabled={uploading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFileChosen(file);
            }}
          />
        </label>

        {uploadError && <p className="mt-4 text-sm text-red-600">{uploadError}</p>}
      </main>
    );
  }

  // ── Editor step ──────────────────────────────────────────────────
  if (step === 'editor') {
    return (
      <main className="flex min-h-screen flex-col bg-paper">
        <header className="flex h-14 items-center justify-between border-b border-ink/10 px-4">
          <button onClick={() => setStep('upload')} className="text-sm font-medium text-ink/60">
            Back
          </button>
          <div className="flex items-center gap-3 text-sm font-medium text-ink/70">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="disabled:opacity-30"
            >
              ‹
            </button>
            Page {currentPage}/{pageCount || 1}
            <button
              onClick={() => setCurrentPage((p) => Math.min(pageCount, p + 1))}
              disabled={currentPage >= pageCount}
              className="disabled:opacity-30"
            >
              ›
            </button>
          </div>
          <button onClick={() => void enterReview()} className="text-sm font-medium text-accent">
            Finish
          </button>
        </header>

        <div className="flex-1 overflow-auto p-4">
          {pdfStatus === 'loading' && <p className="text-center text-sm text-ink/50">Loading document…</p>}
          {pdfStatus === 'error' && <p className="text-center text-sm text-red-600">{pdfError}</p>}
          {pdfDoc && (
            <EditorPage
              pdfDoc={pdfDoc}
              pageNumber={currentPage}
              fields={fieldsOnCurrentPage}
              selectedFieldId={selectedFieldId}
              onSelectField={setSelectedFieldId}
              onMoveField={(id, x, y) => updateField(id, { x, y })}
              onResizeField={(id, width, height) => updateField(id, { width, height })}
            />
          )}
        </div>

        {selectedField && (
          <FieldPropertiesPanel
            field={selectedField}
            onChange={(patch) => updateField(selectedField.id, patch)}
            onDelete={() => deleteField(selectedField.id)}
            onOpenSignaturePad={() => setSignaturePadTargetId(selectedField.id)}
          />
        )}

        <nav className="flex h-16 items-center justify-around border-t border-ink/10 bg-white">
          <button onClick={() => setShowAddField(true)} className="text-sm font-medium text-ink/70">
            Fields
          </button>
          <button onClick={handleSignatureShortcut} className="text-sm font-medium text-ink/70">
            Signature
          </button>
          <button onClick={() => setShowMore(true)} className="text-sm font-medium text-ink/70">
            More
          </button>
        </nav>

        {showAddField && (
          <BottomSheet onClose={() => setShowAddField(false)} title="Add a field">
            <div className="grid grid-cols-2 gap-3 p-4">
              {(['text', 'date', 'checkbox', 'signature'] as FieldType[]).map((type) => (
                <button
                  key={type}
                  onClick={() => addField(type)}
                  className="h-16 rounded-xl2 border border-ink/10 text-sm font-medium capitalize"
                >
                  {type}
                </button>
              ))}
            </div>
          </BottomSheet>
        )}

        {showMore && (
          <BottomSheet onClose={() => setShowMore(false)} title="More">
            <div className="flex flex-col gap-2 p-4">
              <Link href="/" className="h-12 rounded-xl2 border border-ink/10 text-center text-sm font-medium leading-[3rem] text-red-600">
                Start over
              </Link>
            </div>
          </BottomSheet>
        )}

        {signaturePadTargetId && (
          <SignaturePad onConfirm={handleSignatureConfirm} onCancel={() => setSignaturePadTargetId(null)} />
        )}
      </main>
    );
  }

  // ── Review / payment / download step ────────────────────────────
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-6 py-12">
      <button onClick={() => setStep('editor')} className="mb-8 self-start text-sm text-ink/50">
        ← Back to editing
      </button>

      <h1 className="text-2xl font-semibold text-ink">Review</h1>

      {missingRequired.length > 0 ? (
        <div className="mt-6 rounded-xl2 border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm font-medium text-amber-800">Missing required fields</p>
          <ul className="mt-2 list-disc pl-5 text-sm text-amber-800">
            {missingRequired.map((f) => (
              <li key={f.id}>{f.label || f.type} (page {f.page + 1})</li>
            ))}
          </ul>
        </div>
      ) : finishStage === 'done' ? (
        <div className="mt-6 flex flex-col gap-3">
          <div className="rounded-xl2 border border-green-300 bg-green-50 p-4 text-sm text-green-800">
            Your document has downloaded. Since nothing is stored on our servers, this is the only copy — save it
            somewhere safe before leaving this screen.
          </div>
          {resultUrl && (
            <>
              <button
                onClick={() => triggerDownload(resultUrl)}
                className="h-12 w-full rounded-xl2 border border-ink/10 text-sm font-medium text-ink"
              >
                Download again
              </button>
              <a
                href={resultUrl}
                target="_blank"
                rel="noopener"
                className="text-center text-sm font-medium text-accent"
              >
                Download didn&apos;t start? Open the PDF
              </a>
            </>
          )}
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-4">
          <p className="text-sm text-ink/60">All required fields are filled.</p>
          {entitlement && (
            <p className="text-sm text-ink/60">
              {paidPaymentIdRef.current || entitlement.unusedPaymentId
                ? 'You already paid for a document that wasn’t delivered — this one is covered.'
                : entitlement.requiresPayment
                  ? `This will cost ${entitlement.priceAmount} ${entitlement.priceCurrency}.`
                  : `${entitlement.freeCompletionsRemaining} free completion${entitlement.freeCompletionsRemaining === 1 ? '' : 's'} remaining — this one is free.`}
            </p>
          )}
          {finishing && (
            <p className="text-sm font-medium text-amber-700">Please keep this screen open until the download starts.</p>
          )}
          <button
            onClick={() => void handleFinish()}
            disabled={finishing || !entitlement}
            className="h-14 w-full rounded-xl2 bg-accent text-base font-medium text-white disabled:opacity-50"
          >
            {finishStage === 'paying'
              ? 'Waiting for Pi payment…'
              : finishStage === 'generating'
                ? 'Generating…'
                : entitlement?.requiresPayment && !paidPaymentIdRef.current && !entitlement.unusedPaymentId
                  ? `Pay ${entitlement.priceAmount} ${entitlement.priceCurrency} & Download`
                  : 'Download'}
          </button>
        </div>
      )}

      {reviewError && <p className="mt-4 text-sm text-red-600">{reviewError}</p>}
    </main>
  );
}

function isEmptyValue(value: EditorField['value']): boolean {
  if (value === null) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  return false;
}

function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/30" onClick={onClose}>
      <div className="rounded-t-xl2 bg-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex h-12 items-center justify-between border-b border-ink/10 px-4">
          <span className="text-sm font-medium">{title}</span>
          <button onClick={onClose} className="text-sm text-ink/50">
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
