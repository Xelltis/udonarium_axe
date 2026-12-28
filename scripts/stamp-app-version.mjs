#!/usr/bin/env node
// Finishes `dist/index.html` with what only the finished build tells.
//
// The app's version, where the page says `__APP_VERSION__`: the page asks ahead for the translation
// file under the same address the app does, which carries the version.
//
// The files the first script sends for as it runs (`beside-main`, see src/main.ts): the app starts only
// once they have come, so the page sends for them along with the first script.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf-8'));
const index = resolve(root, 'dist/index.html');
const html = readFileSync(index, 'utf-8');

function fail(problem) {
  console.error(`[stamp-app-version] ${problem}`);
  process.exit(1);
}

/** The files a script of the build imports as it is loaded, and those they import in turn. */
function importedBy(file, found = new Set()) {
  const code = readFileSync(resolve(root, 'dist', file), 'utf-8');
  for (const [, , name] of code.matchAll(/(^|[;}\n])import(?:[^'"`();]*?from)?\s*["']\.\/([\w.-]+\.js)["']/g)) {
    if (found.has(name)) continue;
    found.add(name);
    importedBy(name, found);
  }
  return found;
}

if (!html.includes('__APP_VERSION__')) fail(`no __APP_VERSION__ in ${index}`);
const main = html.match(/<script src="(main-[\w-]+\.js)"/)?.[1];
if (!main) fail(`no first script in ${index}`);
const beside = readFileSync(resolve(root, 'dist', main), 'utf-8').match(
  /import\(["'`]\.\/(beside-main-[\w-]+\.js)["'`]\)/
)?.[1];
if (!beside) fail(`${main} sends for no beside-main`);
const wanted = [beside, ...[...importedBy(beside)].filter((file) => file !== main)];
const links = wanted.map((file) => `<link rel="modulepreload" href="${file}" />`).join('');

writeFileSync(
  index,
  html.replaceAll('__APP_VERSION__', encodeURIComponent(version)).replace('</head>', `${links}</head>`)
);
console.log(`[stamp-app-version] ${index} <- ${version}, ${wanted.length} files sent for beside ${main}`);
