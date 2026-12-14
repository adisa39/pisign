import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { AuthProvider } from '@/lib/pi/AuthProvider';
import { BrowserGate } from '@/components/BrowserGate';
import './globals.css';

export const metadata: Metadata = {
  title: 'Inkwell — Fill. Sign. Download.',
  description: 'Fill in and sign documents from inside the Pi Browser. Nothing you upload is stored.',
  applicationName: 'Inkwell',
  icons: { apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#F5F6F3',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* Must be present in every environment, including production —
            the Pi Browser does not inject window.Pi for you. */}
        <Script src="https://sdk.minepi.com/pi-sdk.js" strategy="beforeInteractive" />
      </head>
      <body className="min-h-[100dvh]">
        <AuthProvider>
          <BrowserGate>{children}</BrowserGate>
        </AuthProvider>
      </body>
    </html>
  );
}
