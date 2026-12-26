// Fonts, character maps and image decoders that pdf.js loads while drawing.
import { cp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
for (const folder of ['standard_fonts', 'cmaps', 'wasm']) {
  await cp(join(root, folder), join('public/pdfjs', folder), { recursive: true });
}
