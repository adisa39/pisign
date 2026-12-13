// Renders the logo (src/app/icon.svg) to PNG icons in public/icons.
// Run after changing the logo: npm run icons
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const svg = readFileSync(new URL('../src/app/icon.svg', import.meta.url), 'utf8');
const sizes = { 'icon-512.png': 512, 'icon-192.png': 192, 'apple-touch-icon.png': 180 };
for (const [name, size] of Object.entries(sizes)) {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(new URL(`../public/icons/${name}`, import.meta.url), png);
  console.log(`public/icons/${name}  ${size}x${size}  ${png.length} bytes`);
}
