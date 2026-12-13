// Renders the logo (src/app/icon.svg) to PNG icons in public/icons.
// Run after changing the logo: npm run icons
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const svg = readFileSync(new URL('../src/app/icon.svg', import.meta.url), 'utf8');
// Square, full-bleed version (no rounded corners) for app stores such as the
// Pi Developer Portal, which want exactly 1024×1024 and apply their own mask.
const squareSvg = svg.replace('rx="16"', 'rx="0"');
const sizes = {
  'icon-1024.png': [1024, squareSvg],
  'icon-512.png': [512, svg],
  'icon-192.png': [192, svg],
  'apple-touch-icon.png': [180, squareSvg],
};
for (const [name, [size, source]] of Object.entries(sizes)) {
  const png = new Resvg(source, { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(new URL(`../public/icons/${name}`, import.meta.url), png);
  console.log(`public/icons/${name}  ${size}x${size}  ${png.length} bytes`);
}
