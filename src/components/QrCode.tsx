'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** A QR code drawn in the browser (nothing is sent anywhere to make it). */
export function QrCode({ value, size = 184, label }: { value: string; size?: number; label: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(value, { margin: 1, width: size * 2, errorCorrectionLevel: 'M', color: { dark: '#1B1F1A', light: '#FFFFFF' } })
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });
    return () => {
      cancelled = true;
    };
  }, [value, size]);

  return (
    <div
      className="flex items-center justify-center rounded-2xl border border-line bg-white p-2"
      style={{ width: size + 18, height: size + 18 }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a generated data: URL, nothing to optimize */}
      {src ? <img src={src} width={size} height={size} alt={label} /> : null}
    </div>
  );
}
