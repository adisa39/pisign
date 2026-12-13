import Link from 'next/link';

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  const supportEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL;
  return (
    <main className="mx-auto max-w-2xl px-6 py-12 text-ink">
      <Link href="/" className="text-sm text-ink/50">
        ← Inkwell
      </Link>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-ink/50">Last updated {updated}</p>
      <div className="legal mt-8 space-y-4 text-[15px] leading-relaxed text-ink/80">{children}</div>
      <p className="mt-10 text-sm text-ink/60">
        Questions?{' '}
        {supportEmail ? (
          <a className="text-accent" href={`mailto:${supportEmail}`}>
            {supportEmail}
          </a>
        ) : (
          'Contact the Inkwell team through the app’s listing in the Pi Browser.'
        )}
      </p>
    </main>
  );
}
