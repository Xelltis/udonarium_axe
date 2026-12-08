import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** The folders whose code carries doc comments: the application, its end-to-end tests, the scripts and the AI link's bridge. */
const CODE_ROOTS = ['src', 'e2e', 'scripts', 'tools/axe-mcp/src'];

/** The code files under a folder, those built or fetched left out. */
function codeUnder(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory).flatMap((entry) => {
    if (entry === 'node_modules' || entry === 'dist') return [];
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return codeUnder(path);
    return /\.(?:ts|mts|mjs|js)$/.test(path) ? [path] : [];
  });
}

/**
 * Where a doc comment is followed at once by another, each with where it stands: the first then
 * describes nothing, as an editor shows only the one nearest to what follows. One is left so where
 * what it described was moved, taken away, or given a doc of its own beneath it.
 */
function stackedDocsIn(path: string, text: string): string[] {
  return [...text.matchAll(/\*\/[ \t]*\r?\n[ \t]*\/\*\*/g)].map(
    (stack) => `${path}:${text.slice(0, stack.index).split('\n').length}`
  );
}

describe('the doc comments of the code', () => {
  it('are told apart where one stands right over another', () => {
    const text = [
      '/** Moved away. */',
      '/**',
      ' * The one kept.',
      ' */',
      'const kept = 1;',
      '',
      '/** Alone. */',
      'let alone;',
    ];

    expect(stackedDocsIn('a.ts', text.join('\n'))).toEqual(['a.ts:1']);
    expect(stackedDocsIn('b.ts', text.slice(1).join('\r\n'))).toEqual([]);
  });

  it('each stand over what they describe, none stacked over another', () => {
    const files = CODE_ROOTS.flatMap(codeUnder);
    expect(files.length).toBeGreaterThan(2000);

    expect(files.flatMap((path) => stackedDocsIn(path, readFileSync(path, 'utf8')))).toEqual([]);
  });
});
