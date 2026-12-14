'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { usePdfDocument } from '@/lib/editor/usePdfDocument';
import { EditorPage } from '@/components/editor/EditorPage';
import { SignaturePad } from '@/components/editor/SignaturePad';
import { FieldPropertiesPanel } from '@/components/editor/FieldPropertiesPanel';
import { DEFAULT_FIELD_SIZE, FIELD_TYPE_LABEL, isEmptyValue, type EditorField } from '@/lib/editor/types';
import type { FieldType } from '@/types/enums';
import { runPiPayment } from '@/lib/pi/runPiPayment';
import { piClient } from '@/lib/pi/piClient';
import { isMobileDevice, isPiEnvironment } from '@/lib/pi/environment';
import { claimDraft, clearDraft, latestDraftFor, markFinished, saveDraft } from '@/lib/editor/draftStore';
import { QrCode } from '@/components/QrCode';
import { apiFetch } from '@/lib/api/apiFetch';
import { useAuth } from '@/lib/pi/AuthProvider';
import { formatCurrency, useEntitlement, type Entitlement } from '@/lib/useEntitlement';
import { AppHeader, BottomSheet, ErrorNote } from '@/components/ui/Shell';
import {
  IconAlert,
  IconCalendar,
  IconCheck,
  IconCheckSquare,
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconEdit,
  IconExternal,
  IconHome,
  IconPen,
  IconText,
  IconUpload,
  Spinner,
} from '@/components/ui/Icons';

type Step = 'upload' | 'editor' | 'review' | 'done';

interface RevisionGrant {
  token: string;
  remaining: number;
  expiresAt: number; // unix seconds
}

const TOOLS: { type: FieldType; label: string; icon: (p: { className?: string }) => JSX.Element }[] = [
  { type: 'text', label: 'Text', icon: IconText },
  { type: 'date', label: 'Date', icon: IconCalendar },
  { type: 'checkbox', label: 'Tick', icon: IconCheckSquare },
  { type: 'signature', label: 'Sign', icon: IconPen },
];

export default function NewDocumentPage() {
  const { status: authStatus, login, error: authError, user } = useAuth();
  const router = useRouter();

  const [step, setStep] = useState<Step>('upload');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [fileName, setFileName] = useState<string>('document');

  const [pdfBytes, setPdfBytes] = useState<ArrayBuffer | null>(null);
  const [sourcePdfBytes, setSourcePdfBytes] = useState<ArrayBuffer | null>(null); // kept separate from pdfDoc's transferred copy
  const { pdfDoc, pageCount, status: pdfStatus, error: pdfError } = usePdfDocument(pdfBytes);

  const [fields, setFields] = useState<EditorField[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [signaturePadTargetId, setSignaturePadTargetId] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const completionIdRef = useRef<string>('');
  if (!completionIdRef.current) completionIdRef.current = crypto.randomUUID();
  // A payment that completed but hasn't produced a document yet (e.g.
  // generation failed on a field the Pioneer then fixed). Reused on the
  // next attempt so they are never charged twice for one document.
  const paidPaymentIdRef = useRef<string | null>(null);
  // The finished PDF stays in this tab's memory, so "Download again" works
  // without regenerating or paying again. The Pi Browser can't save a blob:
  // URL, so the server also holds it in memory for 10 minutes behind a
  // private link we hand to the phone's own browser (lib/downloadStore.ts).
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [download, setDownload] = useState<{ token: string; expiresAt: number } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [inPiBrowser, setInPiBrowser] = useState(false);
  useEffect(() => setInPiBrowser(piClient.canOpenInSystemBrowser()), []);
  // Outside the Pi Browser, Pi payments can't run here: the Pioneer pays in
  // the Pi Browser (via a PiNet link) and this tab finishes the document
  // once the server sees the payment. The prepared document is kept on
  // this device meanwhile (lib/editor/draftStore.ts), never on our servers.
  const [regularBrowser, setRegularBrowser] = useState(false);
  useEffect(() => setRegularBrowser(!isPiEnvironment()), []);
  const [handoff, setHandoff] = useState<{ payUrl: string; expiresAt: number } | null>(null);
  const [awaitingPayment, setAwaitingPayment] = useState(false);
  const [awaitingSince, setAwaitingSince] = useState(0);
  const checkingPaymentRef = useRef(false);
  const restoredDraftRef = useRef(false);
  const [revision, setRevision] = useState<RevisionGrant | null>(null);
  const [isRevising, setIsRevising] = useState(false);

  const { entitlement, error: entitlementError, refresh: refreshEntitlement } = useEntitlement(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [finishStage, setFinishStage] = useState<'idle' | 'paying' | 'generating'>('idle');
  const finishing = finishStage !== 'idle';

  const editingField = fields.find((f) => f.id === editingFieldId) ?? null;
  const fieldsOnCurrentPage = useMemo(() => fields.filter((f) => f.page === currentPage - 1), [fields, currentPage]);
  const missingRequired = useMemo(() => fields.filter((f) => f.required && isEmptyValue(f.value)), [fields]);
  const revisionActive = revision !== null && revision.expiresAt * 1000 > Date.now();

  useEffect(() => () => {
    if (resultUrl) URL.revokeObjectURL(resultUrl);
  }, [resultUrl]);

  // ── Upload ───────────────────────────────────────────────────────
  async function handleFileChosen(file: File) {
    setUploadError(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiFetch('/api/uploads/convert', { method: 'POST', body: formData });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: { message: string } } | null;
        throw new Error(
          res.status === 401 ? 'Your sign-in expired. Please sign in with Pi again.' : (json?.error?.message ?? 'Upload failed'),
        );
      }
      const buf = await res.arrayBuffer();
      void clearDraft(completionIdRef.current);
      setFileName(file.name.replace(/\.[^.]+$/, '') || 'document');
      setSourcePdfBytes(buf.slice(0));
      setPdfBytes(buf);
      setFields([]);
      setCurrentPage(1);
      setStep('editor');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  // ── Fields ───────────────────────────────────────────────────────
  const addField = useCallback(
    (type: FieldType) => {
      const size = DEFAULT_FIELD_SIZE[type];
      const sameType = fields.filter((f) => f.type === type).length;
      const newField: EditorField = {
        id: crypto.randomUUID(),
        page: currentPage - 1,
        type,
        label: `${FIELD_TYPE_LABEL[type]}${sameType ? ` ${sameType + 1}` : ''}`,
        required: type !== 'checkbox',
        x: (1 - size.width) / 2,
        // Cascade new fields so they don't land exactly on top of each other.
        y: Math.min(0.4 + (fieldsOnCurrentPage.length % 6) * 0.05, 0.9),
        width: size.width,
        height: size.height,
        value: type === 'checkbox' ? true : null,
      };
      setFields((prev) => [...prev, newField]);
      setSelectedFieldId(newField.id);
      if (type === 'signature') setSignaturePadTargetId(newField.id);
      else if (type !== 'checkbox') setEditingFieldId(newField.id);
      return newField;
    },
    [currentPage, fields, fieldsOnCurrentPage.length],
  );

  function updateField(id: string, patch: Partial<EditorField>) {
    setFields((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }

  function deleteField(id: string) {
    setFields((prev) => prev.filter((f) => f.id !== id));
    setSelectedFieldId(null);
    setEditingFieldId(null);
  }

  function openField(id: string) {
    const field = fields.find((f) => f.id === id);
    if (!field) return;
    setSelectedFieldId(id);
    if (field.type === 'signature' && isEmptyValue(field.value)) setSignaturePadTargetId(id);
    else setEditingFieldId(id);
  }

  function handleSignatureConfirm(pngDataUrl: string) {
    if (signaturePadTargetId) updateField(signaturePadTargetId, { value: pngDataUrl });
    setSignaturePadTargetId(null);
  }

  function goToField(field: EditorField) {
    setStep('editor');
    setCurrentPage(field.page + 1);
    setSelectedFieldId(field.id);
    if (field.type === 'signature') setSignaturePadTargetId(field.id);
    else setEditingFieldId(field.id);
  }

  // ── Review & finish ──────────────────────────────────────────────
  async function enterReview() {
    setSelectedFieldId(null);
    setEditingFieldId(null);
    setReviewError(null);
    setStep('review');
    if (!revisionActive) await refreshEntitlement();
  }

  function triggerDownload(url: string) {
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName}-signed.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /**
   * Returns true once the document was created. `doc` is the stored copy
   * when finishing after a Pi Browser payment — file AND entries together,
   * so they always belong to the same document.
   */
  async function handleFinish(paidWith?: string, doc?: { source: ArrayBuffer; fields: EditorField[] }): Promise<boolean> {
    const source = doc?.source ?? sourcePdfBytes;
    const docFields = doc?.fields ?? fields;
    if (!source || docFields.some((f) => f.required && isEmptyValue(f.value)) || finishing) return false;
    setReviewError(null);
    const useRevision = revisionActive ? revision : null;

    try {
      let paymentId: string | undefined;
      if (!useRevision) {
        // Prefer, in order: a payment already made in this session, a
        // paid-but-unused payment the server knows about, then a new one.
        paymentId = paidWith ?? paidPaymentIdRef.current ?? entitlement?.unusedPaymentId ?? undefined;
        if (!paymentId && entitlement?.requiresPayment && regularBrowser) {
          await startHandoff();
          return false;
        }
        if (!paymentId && entitlement?.requiresPayment) {
          setFinishStage('paying');
          const result = await runPiPayment(completionIdRef.current, entitlement.priceAmount, 'Inkwell — document completion');
          paymentId = result.piPaymentId;
          paidPaymentIdRef.current = paymentId;
        }
      }

      setFinishStage('generating');
      const formData = new FormData();
      formData.append('file', new Blob([source], { type: 'application/pdf' }), 'document.pdf');
      formData.append(
        'payload',
        JSON.stringify({
          completionId: completionIdRef.current,
          fields: docFields.map(({ id: _id, ...rest }) => ({ ...rest, label: rest.label.trim() || FIELD_TYPE_LABEL[rest.type] })),
          ...(useRevision ? { revisionToken: useRevision.token } : paymentId ? { paymentId } : {}),
        }),
      );

      const res = await apiFetch('/api/completions', { method: 'POST', body: formData });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: { code?: string; message: string } } | null;
        if (useRevision && res.status === 409) {
          // Revision window closed — continue as a normal completion.
          setRevision(null);
          await refreshEntitlement();
        }
        throw new Error(
          res.status === 401
            ? 'Your sign-in expired. Go to the home screen and sign in with Pi again — your payment, if any, is kept.'
            : (json?.error?.message ?? 'Could not create the final document. Please try again.'),
        );
      }

      const blob = await res.blob();
      paidPaymentIdRef.current = null; // consumed by this completion
      const token = res.headers.get('X-Revision-Token');
      const remaining = Number(res.headers.get('X-Revision-Remaining'));
      const expiresAt = Number(res.headers.get('X-Revision-Expires'));
      setRevision(token && remaining > 0 && expiresAt ? { token, remaining, expiresAt } : null);

      const downloadToken = res.headers.get('X-Download-Token');
      const downloadExpires = Number(res.headers.get('X-Download-Expires'));
      setDownload(downloadToken && downloadExpires ? { token: downloadToken, expiresAt: downloadExpires } : null);
      setSaveError(null);

      const url = URL.createObjectURL(blob);
      setResultUrl(url);
      // Starts the download in ordinary browsers. The Pi Browser can't save
      // blob: URLs, and opening the system browser needs a tap, so there the
      // Done screen's Download button does it.
      if (!piClient.canOpenInSystemBrowser()) triggerDownload(url);
      setStep('done');
      return true;
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      return false;
    } finally {
      setFinishStage('idle');
    }
  }

  // ── Paying in the Pi Browser (regular browsers only) ─────────────
  async function createHandoffLink(): Promise<void> {
    const res = await apiFetch('/api/payments/handoff', { method: 'POST' });
    const json = (await res.json().catch(() => null)) as {
      ok: boolean;
      data?: { payUrl: string; expiresAt: number };
      error?: { message: string };
    } | null;
    if (!res.ok || !json?.ok || !json.data) {
      throw new Error(
        res.status === 401
          ? 'Your sign-in expired. Sign in with Pi again — your document is kept on this device.'
          : (json?.error?.message ?? 'Couldn’t prepare the payment link. Please try again.'),
      );
    }
    setHandoff(json.data);
  }

  async function startHandoff() {
    if (!sourcePdfBytes || !user) return;
    try {
      // Kept on this device so the document survives the trip to the Pi Browser.
      await saveDraft({
        ownerId: user.id,
        fileName,
        completionId: completionIdRef.current,
        sourcePdf: sourcePdfBytes.slice(0),
        fields,
      });
      await createHandoffLink();
      setAwaitingPayment(true);
      setAwaitingSince(Date.now());
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Couldn’t prepare the payment. Please try again.');
    }
  }

  async function checkForPayment() {
    if (checkingPaymentRef.current || !user) return;
    checkingPaymentRef.current = true;
    try {
      const e = await refreshEntitlement();
      if (!e || (e.requiresPayment && !e.unusedPaymentId)) return;
      // Paid (or free again). Take this document's stored copy so that, if
      // another tab sees the payment too, only one of them finishes it.
      const claim = await claimDraft(completionIdRef.current, user.id);
      if (claim.status === 'finished-elsewhere') {
        setAwaitingPayment(false);
        setHandoff(null);
        setReviewError('This document was already finished in another Inkwell tab or window. Look for the download there.');
        return;
      }
      // 'missing': the stored copy expired or storage failed — this tab still
      // has the document in memory, and the server refuses to finish the same
      // document twice, so it's safe to go ahead with it.
      const doc = claim.status === 'claimed' ? { source: claim.draft.sourcePdf, fields: claim.draft.fields } : undefined;
      if (!doc && !sourcePdfBytes) return;
      setAwaitingPayment(false);
      setHandoff(null);
      const ok = await handleFinish(e.unusedPaymentId ?? undefined, doc);
      if (ok) {
        await markFinished(completionIdRef.current, user.id);
      } else if (claim.status === 'claimed') {
        // Keep it for another try (the payment stays unused until a document is made).
        const d = claim.draft;
        await saveDraft({ ownerId: d.ownerId, completionId: d.completionId, fileName: d.fileName, sourcePdf: d.sourcePdf, fields: d.fields }).catch(
          () => undefined,
        );
      }
    } finally {
      checkingPaymentRef.current = false;
    }
  }
  // The timer below always calls the latest version (current state).
  const checkForPaymentRef = useRef(checkForPayment);
  checkForPaymentRef.current = checkForPayment;

  // While waiting, check every few seconds — but only while this tab is on
  // screen, so a background tab doesn't race the one the Pioneer is using,
  // and only for the life of a payment link (coming back to the tab, or
  // "Check now", still checks after that).
  useEffect(() => {
    if (!awaitingPayment || step !== 'review') return;
    const tick = () => {
      if (document.visibilityState === 'visible') void checkForPaymentRef.current();
    };
    const timer = window.setInterval(() => {
      if (Date.now() - awaitingSince > POLL_FOR_MS) window.clearInterval(timer);
      else tick();
    }, 4000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    tick();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [awaitingPayment, step, awaitingSince]);

  // Payment links last 30 minutes: get a fresh one shortly before it expires,
  // so the button never sends the Pioneer to a dead link.
  useEffect(() => {
    if (!awaitingPayment || !handoff) return;
    const refreshIn = Math.max(0, handoff.expiresAt * 1000 - Date.now() - 60_000);
    const timer = window.setTimeout(() => {
      void createHandoffLink().catch(() => setHandoff(null));
    }, refreshIn);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awaitingPayment, handoff]);

  // Back from the Pi Browser into a fresh tab (or the phone unloaded this
  // one): pick up the document waiting for payment.
  useEffect(() => {
    if (!regularBrowser || authStatus !== 'authenticated' || !user || step !== 'upload' || restoredDraftRef.current) return;
    restoredDraftRef.current = true;
    // Only this account's documents; others' are deleted from the device.
    void latestDraftFor(user.id).then((draft) => {
      if (!draft) return;
      completionIdRef.current = draft.completionId;
      setFileName(draft.fileName);
      setSourcePdfBytes(draft.sourcePdf.slice(0));
      setPdfBytes(draft.sourcePdf.slice(0));
      setFields(draft.fields);
      setCurrentPage(1);
      setStep('review');
      setAwaitingPayment(true);
      setAwaitingSince(Date.now());
      void createHandoffLink().catch(() => undefined); // a fresh link, in case they need to pay still
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regularBrowser, authStatus, user, step]);

  function backToEditing() {
    // Edits would make the stored copy stale; a payment made meanwhile is
    // still found ("Already paid") when they finish again.
    if (awaitingPayment) {
      setAwaitingPayment(false);
      setHandoff(null);
      void clearDraft(completionIdRef.current);
    }
    setStep('editor');
  }

  function serverFileUrl(inline: boolean): string | null {
    if (!download || download.expiresAt * 1000 <= Date.now()) return null;
    const name = encodeURIComponent(`${fileName}-signed`);
    return `${window.location.origin}/api/downloads/${download.token}?name=${name}${inline ? '&inline=1' : ''}`;
  }

  async function saveResult(inline: boolean) {
    setSaveError(null);
    const serverUrl = serverFileUrl(inline);
    if (piClient.canOpenInSystemBrowser()) {
      if (!serverUrl) {
        setSaveError('The download link has expired (links last 10 minutes). Tap “Revise this document” and finish again to get a new one.');
        return;
      }
      try {
        await piClient.openInSystemBrowser(serverUrl);
      } catch {
        setSaveError('Couldn’t open your phone’s browser. Update the Pi Browser and try again.');
      }
      return;
    }
    // Ordinary browsers: a real https link behaves best on phones; the
    // in-tab copy works even after the server link has expired.
    if (inline) {
      window.open(serverUrl ?? resultUrl ?? '', '_blank', 'noopener');
    } else {
      triggerDownload(serverUrl ?? resultUrl ?? '');
    }
  }

  function startRevision() {
    // Each completion needs its own id; the document and fields stay as they were.
    completionIdRef.current = crypto.randomUUID();
    setIsRevising(true);
    setReviewError(null);
    setStep('editor');
  }

  function leaveToHome() {
    if (step === 'editor' && fields.length > 0 && !isRevising) setConfirmLeave(true);
    else router.push('/');
  }

  // ── Auth gate ────────────────────────────────────────────────────
  if (authStatus !== 'authenticated') {
    return (
      <div className="flex min-h-[100dvh] flex-col">
        <AppHeader />
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 text-center">
          {authStatus === 'restoring' ? (
            <Spinner className="h-7 w-7 text-brand" />
          ) : (
            <>
              <h1 className="text-xl font-semibold">Sign in to continue</h1>
              <p className="mt-2 text-[15px] text-ink/60">Inkwell uses your Pi account to keep track of your free documents.</p>
              <button
                onClick={() => void login()}
                disabled={authStatus === 'authenticating'}
                className="btn-primary mt-6 h-14 w-full text-base"
              >
                {authStatus === 'authenticating' ? (
                  <>
                    <Spinner /> Waiting for Pi…
                  </>
                ) : (
                  'Sign in with Pi'
                )}
              </button>
              {authError && (
                <div className="mt-4 w-full text-left">
                  <ErrorNote>{authError}</ErrorNote>
                </div>
              )}
              <Link href="/" className="btn-ghost mt-3">
                Back to home
              </Link>
            </>
          )}
        </main>
      </div>
    );
  }

  // ── Upload step ──────────────────────────────────────────────────
  if (step === 'upload') {
    return (
      <div className="flex min-h-[100dvh] flex-col">
        <AppHeader />
        <main className="mx-auto w-full max-w-md flex-1 px-5 pb-10 pt-4">
          <Link href="/" className="btn-ghost -ml-3 h-10 px-3 text-[15px]">
            <IconChevronLeft /> Home
          </Link>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">Choose a document</h1>
          <p className="mt-1.5 text-[15px] text-ink/60">You’ll place your entries on it in the next step.</p>

          <label
            className={`card mt-6 flex min-h-[13rem] cursor-pointer flex-col items-center justify-center gap-3 border-2 border-dashed border-brand/30 px-6 py-8 text-center transition hover:border-brand/60 ${
              uploading ? 'pointer-events-none opacity-80' : ''
            }`}
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">
              {uploading ? <Spinner className="h-6 w-6" /> : <IconUpload className="h-6 w-6" />}
            </span>
            <span className="text-[16px] font-semibold">{uploading ? 'Preparing your document…' : 'Tap to choose a file'}</span>
            <span className="text-[13px] text-ink/50">PDF, JPG, PNG or DOCX · up to 25 MB</span>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.docx,application/pdf,image/png,image/jpeg,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="sr-only"
              disabled={uploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = ''; // allow choosing the same file again after an error
                if (file) void handleFileChosen(file);
              }}
            />
          </label>

          {uploadError && (
            <div className="mt-4">
              <ErrorNote>{uploadError}</ErrorNote>
            </div>
          )}

          <p className="mt-6 text-[13px] leading-relaxed text-ink/50">
            Your file is processed in memory to show it here and is never stored on our servers.
          </p>
        </main>
      </div>
    );
  }

  // ── Editor step ──────────────────────────────────────────────────
  if (step === 'editor') {
    const pages = pageCount || 1;
    return (
      <div className="flex h-[100dvh] flex-col bg-[#ECEEEA]">
        <header className="z-30 border-b border-line bg-white">
          <div className="mx-auto flex h-14 max-w-2xl items-center justify-between gap-2 px-2">
            <button onClick={leaveToHome} className="btn-ghost h-10 px-3" aria-label="Home">
              <IconHome />
            </button>
            <div className="min-w-0 text-center">
              <p className="truncate text-[14px] font-semibold">{fileName}</p>
              <p className="text-[12px] text-ink/50">
                {isRevising ? 'Revising · ' : ''}
                {fields.length} field{fields.length === 1 ? '' : 's'}
              </p>
            </div>
            <button
              onClick={() => void enterReview()}
              disabled={fields.length === 0}
              className="btn-primary h-10 px-4 text-[14px]"
            >
              Finish
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto max-w-2xl px-3 pb-6 pt-4">
            {pdfStatus === 'loading' && (
              <div className="flex justify-center py-24">
                <Spinner className="h-7 w-7 text-brand" />
              </div>
            )}
            {pdfStatus === 'error' && <ErrorNote>{pdfError}</ErrorNote>}
            {pdfDoc && (
              <EditorPage
                pdfDoc={pdfDoc}
                pageNumber={currentPage}
                fields={fieldsOnCurrentPage}
                selectedFieldId={selectedFieldId}
                onSelectField={(id) => {
                  setSelectedFieldId(id);
                  if (id !== editingFieldId) setEditingFieldId(null);
                }}
                onOpenField={openField}
                onMoveField={(id, x, y) => updateField(id, { x, y })}
                onResizeField={(id, width, height) => updateField(id, { width, height })}
              />
            )}
            {fields.length === 0 && pdfDoc && (
              <p className="mt-4 text-center text-[13px] text-ink/55">
                Pick a tool below to place an entry, then drag it where it belongs.
              </p>
            )}
            {selectedFieldId && !editingFieldId && (
              <p className="mt-3 text-center text-[12px] text-ink/50">Drag to move · drag the dot to resize · tap again to edit</p>
            )}
          </div>
        </div>

        {pages > 1 && !editingField && (
          <div className="flex justify-center bg-transparent py-2">
            <div className="flex items-center gap-1 rounded-full border border-line bg-white px-1 py-1 shadow-card">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                className="rounded-full p-1.5 disabled:opacity-30"
                aria-label="Previous page"
              >
                <IconChevronLeft />
              </button>
              <span className="min-w-[4.5rem] text-center text-[13px] font-medium tabular-nums">
                Page {currentPage} / {pages}
              </span>
              <button
                onClick={() => setCurrentPage((p) => Math.min(pages, p + 1))}
                disabled={currentPage >= pages}
                className="rounded-full p-1.5 disabled:opacity-30"
                aria-label="Next page"
              >
                <IconChevronRight />
              </button>
            </div>
          </div>
        )}

        {editingField ? (
          <FieldPropertiesPanel
            field={editingField}
            onChange={(patch) => updateField(editingField.id, patch)}
            onDelete={() => deleteField(editingField.id)}
            onDone={() => {
              setEditingFieldId(null);
              setSelectedFieldId(null);
            }}
            onOpenSignaturePad={() => setSignaturePadTargetId(editingField.id)}
          />
        ) : (
          <nav className="pb-safe border-t border-line bg-white pt-2" aria-label="Add a field">
            <div className="mx-auto grid max-w-2xl grid-cols-4 gap-1 px-2">
              {TOOLS.map(({ type, label, icon: Icon }) => (
                <button
                  key={type}
                  onClick={() => addField(type)}
                  disabled={!pdfDoc}
                  className="flex h-14 flex-col items-center justify-center gap-1 rounded-xl text-[12px] font-medium text-ink/75 transition hover:bg-brand-soft active:scale-95 disabled:opacity-40"
                >
                  <Icon className="h-[22px] w-[22px] text-brand" />
                  {label}
                </button>
              ))}
            </div>
          </nav>
        )}

        {confirmLeave && (
          <BottomSheet title="Leave this document?" onClose={() => setConfirmLeave(false)}>
            <div className="px-5 pb-2">
              <p className="text-[15px] text-ink/65">
                Your entries aren’t saved anywhere, so they’ll be lost. You’ll stay signed in.
              </p>
              <div className="mt-5 flex flex-col gap-2">
                <button onClick={() => setConfirmLeave(false)} className="btn-primary h-12 w-full">
                  Keep editing
                </button>
                <button
                  onClick={() => {
                    void clearDraft(completionIdRef.current);
                    router.push('/');
                  }}
                  className="btn-ghost h-12 w-full text-danger"
                >
                  Leave without finishing
                </button>
              </div>
            </div>
          </BottomSheet>
        )}

        {signaturePadTargetId && (
          <SignaturePad onConfirm={handleSignatureConfirm} onCancel={() => setSignaturePadTargetId(null)} />
        )}
      </div>
    );
  }

  // ── Done step: only "revise" or "home" from here ─────────────────
  if (step === 'done') {
    return (
      <div className="flex min-h-[100dvh] flex-col">
        <AppHeader />
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-10 pt-10">
          <div className="flex flex-col items-center text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand text-white shadow-card">
              <IconCheck className="h-8 w-8" />
            </span>
            <h1 className="mt-4 text-2xl font-bold tracking-tight">Your document is ready</h1>
            <p className="mt-1.5 text-[15px] text-ink/60">
              {inPiBrowser
                ? 'Tap Download to save the signed PDF with your phone’s browser.'
                : 'The signed PDF is downloading to your device.'}
            </p>
          </div>

          {resultUrl && (
            <div className="card mt-6 p-4">
              <p className="truncate text-[15px] font-semibold">{fileName}-signed.pdf</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button onClick={() => saveResult(false)} className="btn-secondary h-11 text-[14px]">
                  <IconDownload /> Download
                </button>
                <button onClick={() => saveResult(true)} className="btn-secondary h-11 text-[14px]">
                  <IconExternal /> Open
                </button>
              </div>
              {saveError && (
                <div className="mt-3">
                  <ErrorNote>{saveError}</ErrorNote>
                </div>
              )}
              <p className="mt-3 flex items-start gap-2 text-[12px] leading-relaxed text-ink/55">
                <IconAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                {download
                  ? `We don’t keep a copy: the download link stops working at ${formatTime(download.expiresAt)}. Save the file before then.`
                  : 'We don’t keep a copy. Save the file before you leave this screen.'}
              </p>
            </div>
          )}

          <div className="mt-auto flex flex-col gap-2 pt-8">
            <button onClick={startRevision} className="btn-primary h-14 w-full text-base">
              <IconEdit /> Revise this document
            </button>
            <p className="pb-1 text-center text-[12px] text-ink/50">
              {revisionActive && revision
                ? `Fixing something is free: ${revision.remaining} more time${revision.remaining === 1 ? '' : 's'} until ${formatTime(revision.expiresAt)}.`
                : 'Revising now counts as a new document.'}
            </p>
            <Link href="/" className="btn-secondary h-14 w-full text-base">
              <IconHome /> Back to home
            </Link>
          </div>
        </main>
      </div>
    );
  }

  // ── Review / payment step ────────────────────────────────────────
  return (
    <div className="flex min-h-[100dvh] flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-5 pb-40 pt-4">
        <button onClick={backToEditing} disabled={finishing} className="btn-ghost -ml-3 h-10 px-3 text-[15px]">
          <IconChevronLeft /> Back to editing
        </button>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Review & finish</h1>

        <section className="card mt-5 divide-y divide-line">
          <Row label="Document" value={fileName} />
          <Row label="Pages" value={String(pageCount || 1)} />
          <Row label="Entries" value={String(fields.length)} />
        </section>

        {missingRequired.length > 0 ? (
          <section className="mt-5 rounded-xl2 border border-amber-300 bg-amber-50 p-4">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-amber-900">
              <IconAlert className="h-5 w-5" /> Fill these in first
            </p>
            <ul className="mt-3 space-y-2">
              {missingRequired.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 rounded-xl bg-white px-3 py-2.5">
                  <span className="min-w-0 truncate text-[14px]">
                    {f.label || FIELD_TYPE_LABEL[f.type]} <span className="text-ink/45">· page {f.page + 1}</span>
                  </span>
                  <button onClick={() => goToField(f)} className="shrink-0 text-[14px] font-semibold text-brand">
                    Fill in
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : awaitingPayment ? (
          <HandoffCard
            payUrl={handoff?.payUrl ?? null}
            price={entitlement ? `${entitlement.priceAmount} ${formatCurrency(entitlement.priceCurrency)}` : null}
            onCheckNow={() => void checkForPayment()}
          />
        ) : (
          <PriceCard
            revision={revisionActive ? revision : null}
            entitlement={entitlement}
            paidAlready={!!paidPaymentIdRef.current}
            regularBrowser={regularBrowser}
          />
        )}

        {(reviewError ?? (!revisionActive ? entitlementError : null)) && (
          <div className="mt-4">
            <ErrorNote>{reviewError ?? entitlementError}</ErrorNote>
          </div>
        )}
        {finishing && (
          <p className="mt-4 text-center text-[13px] font-medium text-amber-700">Keep this screen open until the download starts.</p>
        )}
      </main>

      {missingRequired.length === 0 && !awaitingPayment && (
        <div className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line/70 bg-paper/95 pt-3 backdrop-blur">
          <div className="mx-auto max-w-md px-5">
            <button
              onClick={() => void handleFinish()}
              disabled={finishing || (!revisionActive && !entitlement)}
              className="btn-primary h-14 w-full text-base"
            >
              {finishStage === 'paying' ? (
                <>
                  <Spinner /> Waiting for Pi payment…
                </>
              ) : finishStage === 'generating' ? (
                <>
                  <Spinner /> Creating your PDF…
                </>
              ) : needsPayment(revisionActive, entitlement, !!paidPaymentIdRef.current) && entitlement ? (
                regularBrowser ? (
                  `Pay ${entitlement.priceAmount} ${formatCurrency(entitlement.priceCurrency)} in the Pi Browser`
                ) : (
                  `Pay ${entitlement.priceAmount} ${formatCurrency(entitlement.priceCurrency)} & download`
                )
              ) : (
                <>
                  <IconDownload /> Create & download PDF
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// How long a waiting tab keeps checking on its own (a payment link's life).
const POLL_FOR_MS = 30 * 60 * 1000;

function needsPayment(revisionActive: boolean, e: Entitlement | null, paidAlready: boolean): boolean {
  return !revisionActive && !!e?.requiresPayment && !e.unusedPaymentId && !paidAlready;
}

function PriceCard({
  revision,
  entitlement,
  paidAlready,
  regularBrowser,
}: {
  revision: RevisionGrant | null;
  entitlement: Entitlement | null;
  paidAlready: boolean;
  regularBrowser: boolean;
}) {
  let title: string;
  let detail: string;
  if (revision) {
    title = 'Free revision';
    detail = `You already finished this document. Changes are free until ${formatTime(revision.expiresAt)}.`;
  } else if (!entitlement) {
    return (
      <section className="card mt-5 flex items-center gap-3 p-4 text-[14px] text-ink/60">
        <Spinner className="h-4 w-4" /> Checking your free documents…
      </section>
    );
  } else if (paidAlready || entitlement.unusedPaymentId) {
    title = 'Already paid';
    detail = 'You paid for a document that wasn’t delivered — this one is covered.';
  } else if (!entitlement.requiresPayment) {
    const left = entitlement.freeCompletionsRemaining - 1;
    title = 'Free';
    detail = `This uses 1 of your free documents (${left} left after this).`;
  } else {
    title = `${entitlement.priceAmount} ${formatCurrency(entitlement.priceCurrency)}`;
    detail = regularBrowser
      ? 'You’ve used your free documents. You’ll pay in the Pi Browser, then this page finishes and downloads the PDF.'
      : 'You’ve used your free documents. You’ll approve the payment in Pi, then the PDF downloads.';
  }
  return (
    <section className="card mt-5 p-4">
      <p className="text-[13px] font-medium uppercase tracking-wide text-ink/45">Cost</p>
      <p className="mt-1 text-2xl font-bold tracking-tight">{title}</p>
      <p className="mt-1 text-[14px] leading-snug text-ink/60">{detail}</p>
    </section>
  );
}

function HandoffCard({ payUrl, price, onCheckNow }: { payUrl: string | null; price: string | null; onCheckNow: () => void }) {
  const [mobile, setMobile] = useState(true);
  useEffect(() => setMobile(isMobileDevice()), []);
  return (
    <section className="card mt-5 p-4">
      <p className="text-[13px] font-medium uppercase tracking-wide text-ink/45">Payment</p>
      <p className="mt-1 text-xl font-bold tracking-tight">Pay{price ? ` ${price}` : ''} in the Pi Browser</p>
      <p className="mt-1 text-[14px] leading-snug text-ink/60">
        {mobile
          ? 'Approve the payment in the Pi Browser, then come back here. Your document finishes and downloads on its own.'
          : 'Scan this with your phone to pay in the Pi Browser. This page finishes and downloads your document once you’ve paid.'}
      </p>
      {payUrl ? (
        mobile ? (
          <a href={payUrl} target="_blank" rel="noopener" className="btn-primary mt-4 h-12 w-full text-[15px]">
            <IconExternal /> Open the Pi Browser to pay
          </a>
        ) : (
          <div className="mt-4 flex justify-center">
            <QrCode value={payUrl} label="QR code that opens the payment in the Pi Browser" />
          </div>
        )
      ) : (
        <div className="mt-4 flex justify-center">
          <Spinner className="h-5 w-5 text-brand" />
        </div>
      )}
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3 text-[13px] text-ink/60">
        <span className="flex items-center gap-2">
          <Spinner className="h-4 w-4" /> Waiting for your payment…
        </span>
        <button onClick={onCheckNow} className="font-semibold text-brand">
          Check now
        </button>
      </div>
      <p className="mt-2 text-[12px] leading-relaxed text-ink/50">
        Your document is kept on this device while you pay, never on our servers.
      </p>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3 text-[15px]">
      <span className="text-ink/55">{label}</span>
      <span className="min-w-0 truncate font-medium">{value}</span>
    </div>
  );
}

function formatTime(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
