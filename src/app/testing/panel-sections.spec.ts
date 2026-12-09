import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const APP = 'src/app';

/** The sources under the app that are drawn, the specs left out: what a class name can be written in. */
function sourcesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return sourcesUnder(path);
    if (path.endsWith('.spec.ts')) return [];
    return path.endsWith('.html') || path.endsWith('.ts') ? [path] : [];
  });
}

/** The opening tags in a source that carry an attribute, each read to the bracket that closes it. */
function tagsMarked(source: string, attribute: string): string[] {
  const tags: string[] = [];
  for (const match of source.matchAll(/<[a-zA-Z][\w-]*/g)) {
    const end = source.indexOf('>', match.index);
    const tag = source.slice(match.index, end + 1);
    if (new RegExp(`\\s${attribute}(\\s|>|=)`).test(tag)) tags.push(tag);
  }
  return tags;
}

describe('the sections of a panel laid out low', () => {
  const sources = sourcesUnder(APP).map((path) => ({ path, text: readFileSync(path, 'utf8') }));

  it('sends no panel’s parts sideways in a band, where a wheel does not reach them', () => {
    const sideways = sources
      .filter(({ text }) => /low:overflow-x-(auto|scroll)|low:\*:w-\d/.test(text))
      .map(({ path }) => path);

    expect(sideways).toEqual([]);
  });

  it('draws a box gathering loose parts into a section as nothing until it is laid out low', () => {
    const drawn = sources.flatMap(({ path, text }) =>
      tagsMarked(text, 'data-panel-section')
        .filter((tag) => !/class="[^"]*\bcontents\b/.test(tag))
        .map((tag) => `${path}: ${tag}`)
    );

    expect(drawn).toEqual([]);
  });

  it('lays the sections out low in a grid that scrolls down and never sideways', () => {
    const sheet = readFileSync('src/styles/base.css', 'utf8');
    const rule = sheet.match(/\[data-panel-low\] \[data-panel-sections\] \{([^}]*)\}/)?.[1] ?? '';

    expect(rule).toContain('display: grid');
    expect(rule).toContain('overflow-x: hidden');
    expect(rule).toContain('overflow-y: auto');
  });
});
