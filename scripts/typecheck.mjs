#!/usr/bin/env node
/**
 * Checks the types of the app, and then those of the specs against the types of the app.
 *
 * Checking the app writes down the types of its sources under node_modules/.cache, and the specs are checked against
 * those instead of the sources, which would otherwise be gone through a second time: with all the specs that took more
 * memory than Node allows itself, and as long again as the app. What was found is kept beside the types, so that a run
 * looks only at what changed since the last and at what that bears on.
 *
 * Types written down of a source the app no longer has are thrown away before the specs are checked, which would go by
 * them otherwise. The specs are left unchecked where the app has mistakes in it.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, 'node_modules/.cache/axe-typecheck');
const TYPES = join(CACHE, 'types');
const KNOWN = join(CACHE, 'app.tsbuildinfo');
const DECLARATION = '.d.ts';

/** Runs the compiler with a tsconfig, and answers what it exits with. */
function check(tsconfig) {
  const compiler = createRequire(import.meta.url).resolve('typescript/lib/tsc.js');
  return spawnSync(process.execPath, [compiler, '-p', join(ROOT, tsconfig)], { stdio: 'inherit' }).status ?? 1;
}

/** The files of some kinds under a folder, by their paths from it with slashes. */
function filesUnder(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, withFileTypes: true }).flatMap((one) =>
    one.isFile() ? [relative(folder, join(one.parentPath, one.name)).split(sep).join('/')] : []
  );
}

/**
 * Which types written down are of no source the app has any more.
 *
 * @param {readonly string[]} written the types, by their paths from the folder they are in
 * @param {readonly string[]} sources the sources the app was last checked with, by their paths from src
 */
export function typesOfNothing(written, sources) {
  const kept = new Set(sources.map((source) => source.replace(/\.ts$/, DECLARATION)));
  return written.filter((one) => one.endsWith(DECLARATION) && !kept.has(one));
}

/** The sources of the app as it was last checked, by their paths from src. */
function sourcesOfApp() {
  const { fileNames } = JSON.parse(readFileSync(KNOWN, 'utf8'));
  return fileNames.map((name) => relative(join(ROOT, 'src'), resolve(CACHE, name)).split(sep).join('/'));
}

function main() {
  // One without the other was left by a run cut short, and the compiler writes down again only what has changed.
  if (!existsSync(KNOWN) || !existsSync(TYPES)) rmSync(CACHE, { recursive: true, force: true });
  const ofApp = check('tsconfig.typecheck-app.json');
  if (ofApp !== 0) return ofApp;
  for (const one of typesOfNothing(filesUnder(TYPES), sourcesOfApp())) rmSync(join(TYPES, one));
  return check('tsconfig.typecheck-spec.json');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main());
