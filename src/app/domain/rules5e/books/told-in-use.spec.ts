import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { NAMES_JA } from '@axe/domain/rules5e/books/names.ja';
import { expect, it } from 'vitest';

const HOME = join(process.cwd(), 'src/app/domain/rules5e');

/** Everything written in the rules but for their tests and the book of names, with no mark before a quote in it. */
function written(): string {
  return readdirSync(HOME, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') && !/\.spec\.ts$|names\.\w+\.ts$/.test(file))
    .map((file) => readFileSync(join(HOME, file), 'utf8'))
    .join('\n')
    .replace(/\\(['"])/g, '$1');
}

/** What each text that is put together out of parts may read like, and whether hardly more than the end of it is written. */
function puttingTogether(source: string): { reads: RegExp; isOpen: boolean }[] {
  const escaped = (part: string): string => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [...source.matchAll(/`([^`]*\$\{[^`]*)`/g)].flatMap(([, text]) => {
    const parts = text.split(/\$\{(?:[^{}]|\{[^{}]*\})*\}/);
    if (parts.join('').trim().length < 8) return [];
    return [
      {
        reads: new RegExp(`^${parts.map(escaped).join('.*?')}$`),
        isOpen: parts[0] === '' && parts.join('').length < 60,
      },
    ];
  });
}

it('has the words in Japanese for no text the rules do not tell of any more', () => {
  const source = written();
  const together = puttingTogether(source);
  const isTold = (text: string): boolean => {
    if (source.includes(text)) return true;
    const [first] = text.split(/(?<=\.) /);
    return together.some(({ reads, isOpen }) => reads.test(text) && (!isOpen || source.includes(first)));
  };
  expect(Object.keys(NAMES_JA.told ?? {}).filter((text) => !isTold(text))).toEqual([]);
});
