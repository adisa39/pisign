import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Terms of Service — Inkwell' };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="December 4, 2026">
      <p>By using Inkwell you agree to these terms. If you don’t agree, please don’t use the app.</p>

      <h2 className="pt-4 text-lg font-semibold text-ink">What Inkwell does</h2>
      <p>
        Inkwell lets you upload a document, add text, dates, checkboxes and a hand-drawn signature, and download the
        result as a PDF. A drawn signature is an image placed on the page. It is not a certified or qualified
        electronic signature, and Inkwell does not verify who signed. Whether it is accepted for a particular purpose
        depends on the people and laws involved. Check before relying on it for anything important.
      </p>

      <h2 className="pt-4 text-lg font-semibold text-ink">Pricing</h2>
      <p>
        Your first free documents are shown in the app. After that, each completed document costs the amount of Pi
        shown before you pay. A free document or a payment is only used up once your finished document has been
        successfully created. If creating it fails after you paid, the payment carries over to your next attempt.
        Keep the screen open until the download starts: once a document is created we can’t send it again. After
        finishing, you can revise the same document and download it again for free, up to 3 times within 30
        minutes.
      </p>

      <h2 className="pt-4 text-lg font-semibold text-ink">Your responsibilities</h2>
      <ul className="list-disc space-y-2 pl-5">
        <li>Only upload documents you have the right to use, and only sign as yourself.</li>
        <li>Don’t use Inkwell for fraud, forgery, or anything illegal.</li>
        <li>Keep your own copy: we don’t store documents, so we can’t recover them.</li>
      </ul>

      <h2 className="pt-4 text-lg font-semibold text-ink">No warranty</h2>
      <p>
        Inkwell is provided “as is”. We work to keep it reliable, but we can’t guarantee it will always be available
        or error-free. Check your finished document before sending it to anyone. To the extent the law allows, we
        are not liable for losses caused by using the app or by its documents.
      </p>

      <h2 className="pt-4 text-lg font-semibold text-ink">Changes</h2>
      <p>We may update these terms. The date at the top shows when they last changed.</p>
    </LegalPage>
  );
}
