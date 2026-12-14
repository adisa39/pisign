import { getDownload } from '@/lib/downloadStore';

export const dynamic = 'force-dynamic';

/**
 * Serves a finished PDF held by downloadStore. No session: this link is
 * opened in the phone's system browser, which doesn't have the Pi Browser
 * session. The 256-bit random token is the permission, and it expires
 * after 10 minutes.
 *
 *   ?name=<file name>   suggested file name (sanitized)
 *   ?inline=1           show in the browser instead of downloading
 */
export async function GET(req: Request, { params }: { params: { token: string } }) {
  const bytes = /^[A-Za-z0-9_-]{20,100}$/.test(params.token) ? getDownload(params.token) : null;
  const privateHeaders = {
    'Cache-Control': 'no-store, private',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
  };

  if (!bytes) {
    return new Response(
      '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>Link expired · Inkwell</title>' +
        '<body style="font-family:system-ui,sans-serif;padding:2rem;max-width:28rem;margin:auto;color:#0F1B2A">' +
        '<h1 style="font-size:1.25rem">This download link has expired</h1>' +
        '<p>For your privacy, finished documents are only kept for 10 minutes. ' +
        'Open Inkwell in the Pi Browser and use “Revise this document” to create it again.</p></body>',
      { status: 410, headers: { 'Content-Type': 'text/html; charset=utf-8', ...privateHeaders } },
    );
  }

  const url = new URL(req.url);
  const rawName = url.searchParams.get('name') ?? 'signed-document';
  const base = rawName.replace(/\.pdf$/i, '').replace(/[^\p{L}\p{N} ._()-]+/gu, '').trim().slice(0, 80) || 'signed-document';
  const fileName = `${base}.pdf`;
  const asciiName = fileName.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '');
  const disposition = url.searchParams.get('inline') === '1' ? 'inline' : 'attachment';

  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Length': String(bytes.byteLength),
      'Content-Disposition': `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      ...privateHeaders,
    },
  });
}
