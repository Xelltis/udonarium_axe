#!/usr/bin/env node
// Checks whether dist/ carries the experimental voice features.
//   node scripts/check-experimental-voice.mjs absent   fails if any part of them is in the build
//   node scripts/check-experimental-voice.mjs present  fails if none is
// The default build runs it with `absent`, so the package Axe ships never carries them by mistake.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Words only the voice features put into a build. Every part of them carries at least one: the
 * SkyWay stream's metadata, the room server's voice route, the names the voice effects' and the
 * speech capture's worklets register under, the client the room server's calls go through and the
 * selector of each part drawn on the screen.
 */
export const VOICE_MARKS = [
  'udonarium-voice',
  '/voice/',
  'axe-voice-effects',
  'partytracks',
  'voice-badge',
  'voice-panel',
  'voice-face',
  'voice-seat-mark',
  'voice-table-rings',
  'voice-chat-chip',
  'voice-tab-mark',
  'voice-transcription-settings',
  'voice-room-space',
  'axe-speech-capture',
  'replay-voice-sound',
  'replay-video-voices',
  'replay-archive-voices',
];

const SCANNED = /\.(m?js|html|json)$/;

/** The files of a build that may carry code or text, as paths from the build's folder. */
export function scannedFiles(dir, base = dir) {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return scannedFiles(full, base);
    return SCANNED.test(entry) ? [relative(base, full).split(sep).join('/')] : [];
  });
}

/** Where in a build's files each voice mark turns up. */
export function marksIn(dir) {
  const found = [];
  for (const file of scannedFiles(dir)) {
    const text = readFileSync(join(dir, file), 'utf8');
    for (const mark of VOICE_MARKS) if (text.includes(mark)) found.push({ file, mark });
  }
  return found;
}

function main() {
  const want = process.argv[2];
  if (want !== 'absent' && want !== 'present') {
    console.error('[check-experimental-voice] usage: check-experimental-voice.mjs absent|present');
    process.exit(2);
  }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const dist = resolve(root, 'dist');
  const found = marksIn(dist);
  if (want === 'absent' && found.length > 0) {
    console.error('[check-experimental-voice] the build carries the experimental voice features:');
    for (const { file, mark } of found) console.error(`  ${file}: ${mark}`);
    process.exit(1);
  }
  if (want === 'present' && found.length === 0) {
    console.error('[check-experimental-voice] the build carries none of the experimental voice features');
    process.exit(1);
  }
  console.log(`[check-experimental-voice] ${want === 'absent' ? 'none found' : `${found.length} found`}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
