// The list of scenarios the site and the app show (website/public/scenarios/index.json).
//
//   node scripts/scenario-list.mjs check          reads every scenario on the list as the app would
//   node scripts/scenario-list.mjs entry <url>    writes the entry of a scenario, to be put on the list
//
// A place written without a site is a file beside the list, read from this checkout, as it is not up yet.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { strFromU8, unzipSync } from 'fflate';

export const LIST = resolve(dirname(fileURLToPath(import.meta.url)), '../website/public/scenarios/index.json');
const MAX_BYTES = 100 * 1024 * 1024;
const MAX_COVER_BYTES = 300 * 1024;
const FROM_ZIP = ['title', 'author', 'summary', 'players', 'minutes', 'system', 'language', 'warnings', 'terms'];

const isAddress = (place) => /^[a-z][a-z\d+.-]*:/i.test(place);

/** The bytes of a scenario, fetched as a page of another site would be let read it. */
async function bytesOf(place, beside) {
  if (!isAddress(place)) return readFileSync(join(beside, place));
  if (!place.startsWith('https://')) throw new Error('it has to be on https');
  const response = await fetch(place, { headers: { origin: 'https://axe.xelltis.com' } });
  if (!response.ok) throw new Error(`the site answered ${response.status}`);
  const allowed = response.headers.get('access-control-allow-origin');
  if (allowed !== '*') throw new Error('the site does not let pages of other sites read it');
  return new Uint8Array(await response.arrayBuffer());
}

/** What a zip says of the scenario in it; throws where it holds none. */
export function aboutIn(bytes) {
  const files = unzipSync(bytes, { filter: ({ name }) => /(^|\/)(data\.xml|scenario\.json)$/.test(name) });
  const named = (name) => Object.entries(files).find(([path]) => path === name || path.endsWith(`/${name}`))?.[1];
  const data = named('data.xml');
  if (!data || !/<room\b/.test(strFromU8(data.subarray(0, 4096)))) throw new Error('it holds no room');
  const about = named('scenario.json');
  if (!about) throw new Error('it holds no scenario.json: write it out under "hand round"');
  const said = JSON.parse(strFromU8(about));
  if (said.format !== 'axe-scenario' || !said.title) throw new Error('its scenario.json names no title');
  return said;
}

/** The entry of a scenario as the list holds it, with what its own zip says of it. */
export function entryOf(url, bytes) {
  const about = aboutIn(bytes);
  const said = Object.fromEntries(FROM_ZIP.filter((key) => about[key]).map((key) => [key, about[key]]));
  return { ...said, url, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}

/** What is wrong with one entry of a list, in words; empty where nothing is. */
export async function problemsOf(entry, beside, read = bytesOf) {
  const problems = [];
  let bytes;
  try {
    bytes = await read(entry.url ?? '', beside);
  } catch (reason) {
    return [`cannot be read: ${reason.message}`];
  }
  if (bytes.length > MAX_BYTES) problems.push('is larger than 100 MB');
  try {
    const found = entryOf(entry.url, bytes);
    for (const key of ['title', 'size', 'sha256']) {
      if (entry[key] !== found[key]) problems.push(`says ${key} ${entry[key]}, but its file says ${found[key]}`);
    }
  } catch (reason) {
    problems.push(reason.message);
  }
  if (entry.cover) {
    if (isAddress(entry.cover)) problems.push('has its cover on another site; put it beside the list');
    else if ((await read(entry.cover, beside)).length > MAX_COVER_BYTES) problems.push('has a cover over 300 KB');
  }
  return problems;
}

async function check() {
  const { format, scenarios } = JSON.parse(readFileSync(LIST, 'utf-8'));
  if (format !== 'axe-scenario-list' || !Array.isArray(scenarios)) throw new Error('the list is no list');
  let wrong = 0;
  for (const entry of scenarios) {
    const problems = await problemsOf(entry, dirname(LIST));
    wrong += problems.length;
    console.log(problems.length ? `✗ ${entry.title}\n  ${problems.join('\n  ')}` : `✓ ${entry.title}`);
  }
  const twice = scenarios.map(({ url }) => url).filter((url, at, all) => all.indexOf(url) !== at);
  for (const url of twice) console.log(`✗ on the list twice: ${url}`);
  console.log(`${scenarios.length} scenarios, ${wrong + twice.length} problems`);
  if (wrong + twice.length > 0) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , asked, place] = process.argv;
  if (asked === 'check') await check();
  else if (asked === 'entry' && place) {
    console.log(JSON.stringify(entryOf(place, await bytesOf(place, dirname(LIST))), null, 2));
  } else {
    console.error('usage: node scripts/scenario-list.mjs check | entry <url>');
    process.exitCode = 2;
  }
}
