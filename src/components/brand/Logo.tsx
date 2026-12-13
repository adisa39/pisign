import { LOGO_MARK_SVG } from './logoMark';

export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 ${className ?? ''}`}
      style={{ width: size, height: size }}
      // Static, trusted markup from logoMark.ts — not user content.
      dangerouslySetInnerHTML={{ __html: LOGO_MARK_SVG.replace('<svg ', '<svg width="100%" height="100%" ') }}
    />
  );
}

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={size} />
      <span className="text-[17px] font-bold tracking-tight text-ink">Inkwell</span>
    </span>
  );
}
