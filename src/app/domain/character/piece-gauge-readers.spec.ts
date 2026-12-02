import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';

/** The one module that says whether a resource shows as a bar, weighing its own say with the room's names. */
const RULE = 'src/app/domain/character/piece-gauge.ts';

/** Where the room's names stand in for nothing, for a room that has no config yet. */
const ROOM = 'src/app/domain/peer/config.ts';

function sources(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = `${dir}/${name}`;
    if (statSync(path).isDirectory()) return sources(path);
    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });
}

describe('what reads whether a resource shows as a bar over its piece', () => {
  const files = sources('src/app').map((path) => ({ path, text: readFileSync(path, 'utf8') }));

  it('reads the resource’s own say in one place, where the room’s names are weighed with it', () => {
    const readers = files
      .filter(({ text }) =>
        /(getAttribute|hasAttribute)\(\s*(DataElementAttribute\.PIECE_GAUGE|'cs-piece-gauge')/.test(text)
      )
      .map(({ path }) => path);

    expect(readers).toEqual([RULE]);
  });

  it('hands every bar drawn, read or counted the room’s names, never a list of none', () => {
    const blind = files
      .filter(({ path, text }) => path !== RULE && path !== ROOM && text.includes('NO_PIECE_GAUGE_NAMES'))
      .map(({ path }) => path);

    expect(blind).toEqual([]);
  });
});
