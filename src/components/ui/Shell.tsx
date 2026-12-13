'use client';

import Link from 'next/link';
import { Logo } from '@/components/brand/Logo';
import { useAuth } from '@/lib/pi/AuthProvider';
import { IconClose } from './Icons';

export function AppHeader({ right }: { right?: React.ReactNode }) {
  const { status, user } = useAuth();
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-paper/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-md items-center justify-between px-4">
        <Link href="/" aria-label="Inkwell home">
          <Logo size={30} />
        </Link>
        {right ??
          (status === 'authenticated' && user ? (
            <span className="max-w-[45%] truncate rounded-full border border-line bg-white px-3 py-1 text-[13px] font-medium text-ink/70">
              @{user.username}
            </span>
          ) : null)}
      </div>
    </header>
  );
}

/** Mobile bottom sheet; a centered dialog from `sm` up. */
export function BottomSheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end bg-ink/30 sm:items-center sm:justify-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="pb-safe max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl bg-white shadow-sheet sm:max-w-md sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-ink/15 sm:hidden" />
        <div className="flex items-center justify-between px-5 pb-1 pt-3">
          <h2 className="text-[17px] font-semibold">{title}</h2>
          <button onClick={onClose} className="-mr-2 rounded-full p-2 text-ink/50 hover:bg-ink/5" aria-label="Close">
            <IconClose />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-xl border border-danger/20 bg-danger/5 px-3.5 py-3 text-sm text-danger">
      {children}
    </p>
  );
}
