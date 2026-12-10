import { readFileSync } from 'node:fs';

import { drawnSourcesUnder, openingTags, tagCarries } from '@axe/testing/drawn-sources';

describe('the sections of a panel laid out low', () => {
  const sources = drawnSourcesUnder('src/app');

  it('sends no panel’s parts sideways in a band, where a wheel does not reach them', () => {
    const sideways = sources
      .filter(({ text }) => /low:overflow-x-(auto|scroll)|low:\*:w-\d/.test(text))
      .map(({ path }) => path);

    expect(sideways).toEqual([]);
  });

  it('draws a box gathering loose parts into a section as nothing until it is laid out low', () => {
    const drawn = sources.flatMap(({ path, text }) =>
      openingTags(text)
        .filter((tag) => tagCarries(tag, 'data-panel-section') && !/class="[^"]*\bcontents\b/.test(tag))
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
