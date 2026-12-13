/**
 * Inkwell's mark: a document with a folded corner and a handwritten
 * signature stroke, on a "signing ink" teal tile. Original artwork —
 * no π symbol, no Pi logo, and none of Pi's purple/gold palette (Pi's
 * listing rules ask apps to avoid Pi's official logo, colors and design
 * elements).
 *
 * One source of truth: the React <Logo>, src/app/icon.svg (keep in sync)
 * and the PNG icons (npm run icons) all use this same SVG.
 */
export const LOGO_MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs><linearGradient id="pisign-g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#14A882"/><stop offset="1" stop-color="#0A5C4A"/></linearGradient></defs>
<rect width="64" height="64" rx="16" fill="url(#pisign-g)"/>
<path d="M21 13h16.5L47 22.5V49a3 3 0 0 1-3 3H21a3 3 0 0 1-3-3V16a3 3 0 0 1 3-3z" fill="#fff"/>
<path d="M37.5 13v7a2.5 2.5 0 0 0 2.5 2.5h7z" fill="#BFE6DA"/>
<rect x="23" y="27" width="15" height="2.6" rx="1.3" fill="#CFE9E0"/>
<rect x="23" y="32.5" width="19" height="2.6" rx="1.3" fill="#CFE9E0"/>
<path d="M23 45.5c2.2-4.6 4.4-6.4 5.6-3.2.9 2.4 1.9 3.3 3.6.2 1.3-2.4 2.6-2.6 3.3-.4.6 1.9 1.8 2.2 3.4.6 1-1 2-1.3 3.1-.7" fill="none" stroke="#0E8A6D" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

export const LOGO_MARK_DATA_URL = `data:image/svg+xml;base64,${
  typeof Buffer !== 'undefined' ? Buffer.from(LOGO_MARK_SVG).toString('base64') : btoa(LOGO_MARK_SVG)
}`;
