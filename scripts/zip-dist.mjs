#!/usr/bin/env node
// Packs the contents of dist/ into axe_{version}.zip, or axe_{version}_{variant}.zip when given a
// variant (`npm run build:experimental` passes experimental-voice, so its package stays apart).
// fflate is already used by file-archiver, so this adds no dependency.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const version = pkg.version;
const distDir = resolve(root, 'dist');
const variant = process.argv[2];
if (variant !== undefined && !/^[a-z0-9-]+$/.test(variant)) {
  console.error(`[zip-dist] 名前に使えない variant です: ${variant}`);
  process.exit(1);
}
const outFile = resolve(distDir, variant ? `axe_${version}_${variant}.zip` : `axe_${version}.zip`);

function collect(dir, files = {}) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      collect(full, files);
    } else if (stat.isFile()) {
      // Leaves out its own zip and those of past versions (to avoid recursion and keep the diff from swelling)
      if (entry.startsWith('axe_') && entry.endsWith('.zip')) continue;
      const rel = relative(distDir, full).split(sep).join('/');
      files[rel] = readFileSync(full);
    }
  }
  return files;
}

try {
  statSync(distDir);
} catch {
  console.error(`[zip-dist] distが存在しません: ${distDir}`);
  process.exit(1);
}

const entries = collect(distDir);
if (Object.keys(entries).length === 0) {
  console.error('[zip-dist] distが空です');
  process.exit(1);
}

const archive = zipSync(entries, { level: 6 });
writeFileSync(outFile, archive);
console.log(
  `[zip-dist] ${outFile} (${(archive.length / 1024 / 1024).toFixed(2)} MB, ${Object.keys(entries).length} files)`
);
