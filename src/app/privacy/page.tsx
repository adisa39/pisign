import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Privacy Policy — Inkwell' };

// Keep this page in step with what the code actually stores: see
// src/models/* and docs/architecture-decisions.md.
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="December 14, 2026">
      <p>
        Inkwell lets you fill in and sign documents with your Pi account, in the Pi Browser or another browser. It is built so that your documents are
        never stored by us. This page explains exactly what is and isn’t kept.
      </p>

      <h2 className="pt-4 text-lg font-semibold text-ink">Your documents and signatures</h2>
      <ul className="list-disc space-y-2 pl-5">
        <li>
          Files you upload, the fields you fill in, your drawn signature, and the finished PDF are processed in memory
          to produce your download and are not saved to our database or file storage.
        </li>
        <li>
          So you can save it from your phone’s own browser, the finished PDF is held in our server’s memory for up to
          10 minutes behind a private, randomly generated link that only you receive. After that, or if the server
          restarts, it is erased. It is never written to our database or disk.
        </li>
        <li>
          Word (.docx) files are converted to PDF with LibreOffice, which needs the file written to a temporary folder
          on our server for a few seconds. That folder is deleted as soon as the conversion finishes.
        </li>
        <li>
          If you use another browser and pay in the Pi Browser, the document you prepared (the file, your entries and
          signature) is kept <em>on your own device</em> while you pay, so it is still there when you come back. It is
          deleted from your device as soon as the document is finished, when you leave it, or after 2 hours, and is
          never sent to us for storage.
        </li>
        <li>
          Because nothing is kept, we cannot send your document again later. Save your download somewhere safe.
        </li>
      </ul>

      <h2 className="pt-4 text-lg font-semibold text-ink">What we do keep</h2>
      <ul className="list-disc space-y-2 pl-5">
        <li>
          <strong>Your Pi identity:</strong> your Pi user ID and username, as confirmed by Pi Network when you sign in.
        </li>
        <li>
          <strong>Usage:</strong> how many free and paid documents you have completed, so the free allowance works.
        </li>
        <li>
          <strong>Payments:</strong> the Pi payment ID, blockchain transaction ID, amount, and status of each payment,
          so a payment unlocks exactly one document and is never charged twice.
        </li>
        <li>
          <strong>Activity record:</strong> a log of actions (for example “signed in”, “document completed”) with
          times, file type, page and field counts, and a SHA-256 fingerprint of the original and finished PDF. A
          fingerprint can confirm whether a given file is the one that was signed, but the document cannot be rebuilt
          from it.
        </li>
        <li>
          <strong>Sign-in session:</strong> a signed session token kept in your browser (not a cookie) that keeps you
          signed in for up to 24 hours. In the Pi Browser it lasts until you close the tab; in other browsers it is
          shared by Inkwell’s tabs until it expires or you sign out. We don’t use advertising or tracking cookies.
        </li>
      </ul>

      <h2 className="pt-4 text-lg font-semibold text-ink">Pi Network</h2>
      <p>
        Sign-in and payments go through Pi Network. In browsers other than the Pi Browser you sign in with Pi
        Sign-in, which confirms your Pi username to us; payments are always made in the Pi Browser. We never see your
        wallet passphrase. Pi Network’s own privacy
        policy covers the data it handles.
      </p>

      <h2 className="pt-4 text-lg font-semibold text-ink">Sharing</h2>
      <p>
        We don’t sell your data or share it with advertisers. It is processed only by the services needed to run
        Inkwell (our hosting provider, our database provider, and Pi Network).
      </p>

      <h2 className="pt-4 text-lg font-semibold text-ink">Your choices</h2>
      <p>
        You can ask us to delete your account record, usage, and activity record using the contact below. Payment
        records may need to be kept where the law requires it.
      </p>
    </LegalPage>
  );
}
