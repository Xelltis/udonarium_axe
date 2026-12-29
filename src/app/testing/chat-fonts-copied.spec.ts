import { globSync, readFileSync } from 'node:fs';

interface CopiedAsset {
  readonly glob: string;
  readonly input: string;
  readonly output: string;
}

const { projects } = JSON.parse(readFileSync('angular.json', 'utf-8')) as {
  projects: Record<string, { architect: { build: Record<string, unknown> } }>;
};

/** Every place the build is told to copy the fonts of the chat from their packages, the default one and those of its variants. */
function copyRules(within: unknown): CopiedAsset[] {
  if (typeof within !== 'object' || within === null) return [];
  const { output } = within as Partial<CopiedAsset>;
  return output === 'assets/fonts/chat' ? [within as CopiedAsset] : Object.values(within).flatMap(copyRules);
}

describe('the fonts of the chat, copied out of their packages', () => {
  const rules = Object.values(projects).flatMap(({ architect }) => copyRules(architect.build));

  it('come with every file their sheets name, wherever the build copies them', () => {
    expect(rules.length).toBeGreaterThan(0);
    for (const { glob, input } of rules) {
      const copied = new Set(globSync(glob, { cwd: input }));
      const sheets = [...copied].filter((path) => path.endsWith('.css'));
      expect(sheets).toHaveLength(5);
      for (const sheet of sheets) {
        const words = readFileSync(`${input}/${sheet}`, 'utf-8');
        const named = [...words.matchAll(/url\((?:'|")?\.\/(files\/[^)'"]+\.woff2)/g)].map(([, path]) => path);
        const folder = sheet.replace(/[^/]+$/, '');
        expect(named.length).toBeGreaterThan(50);
        expect(named.filter((path) => !copied.has(folder + path))).toEqual([]);
      }
    }
  });
});
