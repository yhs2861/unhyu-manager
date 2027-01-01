import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entries = JSON.parse(readFileSync(path.join(root, 'assets-parts/manifest.json'), 'utf8'));
for (const entry of entries) {
  const bytes = Buffer.concat(entry.parts.map(part => readFileSync(path.join(root, part))));
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (bytes.length !== entry.size || digest !== entry.sha256) throw new Error('OCR asset checksum mismatch: ' + entry.path);
  const dest = path.join(root, entry.path);
  writeFileSync(dest + '.tmp', bytes);
  renameSync(dest + '.tmp', dest);
  console.log('Verified OCR asset:', entry.path);
}
