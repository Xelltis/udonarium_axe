#!/usr/bin/env node
// Packs each sample extension under website/public/extensions into the zip that is handed round beside it.
// Usage: node scripts/pack-extension-samples.mjs
// The same files always come to the same zip, so that one packed again without a change is no change.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync } from 'fflate';

const SAMPLES = 'website/public/extensions';
const WRITTEN_AT = new Date('2026-01-01T00:00:00Z');

for (const sample of readdirSync(SAMPLES, { withFileTypes: true })) {
  if (!sample.isDirectory()) continue;
  const folder = join(SAMPLES, sample.name);
  const files = Object.fromEntries(
    readdirSync(folder)
      .sort()
      .map((name) => [name, new Uint8Array(readFileSync(join(folder, name)))])
  );
  writeFileSync(`${folder}.zip`, zipSync(files, { level: 9, mtime: WRITTEN_AT }));
  console.log(`${folder}.zip: ${Object.keys(files).join(', ')}`);
}
