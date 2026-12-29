import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { strToU8, zipSync } from 'fflate';

type Entry = Readonly<Record<string, unknown>>;
type Read = (place: string, beside: string) => Promise<Uint8Array>;
interface Checker {
  entryOf(url: string, bytes: Uint8Array): Entry;
  problemsOf(entry: Entry, beside: string, read: Read): Promise<string[]>;
}

const ABOUT = { format: 'axe-scenario', title: '水車小屋の灯り', author: '', players: { min: 2, max: 4 } };

function zipOf(files: Readonly<Record<string, string>>): Uint8Array {
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
}

describe('the checker of the list of scenarios', () => {
  let entryOf: Checker['entryOf'];
  let problemsOf: Checker['problemsOf'];

  beforeAll(async () => {
    const script = pathToFileURL(resolve('scripts/scenario-list.mjs')).href;
    ({ entryOf, problemsOf } = (await import(/* @vite-ignore */ script)) as Checker);
  });

  const zip = zipOf({ 'data.xml': '<room></room>', 'scenario.json': JSON.stringify(ABOUT) });
  const reading = async (): Promise<Uint8Array> => zip;

  it('writes an entry out of what the zip says of itself', () => {
    expect(entryOf('https://a.example/mill.zip', zip)).toEqual({
      title: '水車小屋の灯り',
      players: { min: 2, max: 4 },
      url: 'https://a.example/mill.zip',
      size: zip.length,
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  });

  it('finds nothing wrong with an entry it wrote', async () => {
    expect(await problemsOf(entryOf('a.zip', zip), '.', reading)).toEqual([]);
  });

  it('tells of a file that is not the one its entry says', async () => {
    const entry = { ...entryOf('a.zip', zip), sha256: 'ab'.repeat(32) };

    expect((await problemsOf(entry, '.', reading)).join()).toContain('sha256');
  });

  it('tells of a zip that holds no scenario, one that cannot be read and a cover on another site', async () => {
    const entry = entryOf('a.zip', zip);
    const noRoom = async (): Promise<Uint8Array> => zipOf({ 'scenario.json': JSON.stringify(ABOUT) });
    const refused = async (): Promise<Uint8Array> => {
      throw new Error('the site answered 404');
    };

    expect((await problemsOf(entry, '.', noRoom)).join()).toContain('it holds no room');
    expect((await problemsOf(entry, '.', refused)).join()).toContain('404');
    expect((await problemsOf({ ...entry, cover: 'https://a.example/c.webp' }, '.', reading)).join()).toContain('cover');
  });
});
