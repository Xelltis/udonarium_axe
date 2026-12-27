import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const VOID = new Set(['input', 'img', 'hr', 'br', 'source', 'path']);

function templatesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return templatesUnder(path);
    return path.endsWith('.html') ? [path] : [];
  });
}

/**
 * The cells of a template that span two columns or more of a grid folded into one: the browser makes up the
 * columns they ask for, and crushes the cells that take one beside them. A cell as wide as the grid is to
 * say so (`col-span-full`), or to be let go of where the grid is folded (`narrow:col-span-1`).
 */
function spansInFoldedGrids(source: string): string[] {
  const found: string[] = [];
  const open: { name: string; folded: boolean }[] = [];
  for (const { 0: tag, 1: closing, 2: name, index } of source.matchAll(/<(\/?)([a-z][\w-]*)\b(?:[^>"]|"[^"]*")*>/g)) {
    if (closing) {
      while (open.length > 0 && open.pop()!.name !== name);
      continue;
    }
    const classes = [...tag.matchAll(/\bclass="([^"]*)"/g)].flatMap((held) => held[1].split(/\s+/));
    const under = open.at(-1);
    if (under?.folded && classes.some((held) => /^col-span-\d/.test(held)) && !classes.includes('narrow:col-span-1')) {
      found.push(`${source.slice(0, index).split('\n').length}: ${classes.find((held) => /^col-span-\d/.test(held))}`);
    }
    if (tag.endsWith('/>') || VOID.has(name)) continue;
    open.push({ name, folded: classes.includes('narrow:grid-cols-1') });
  }
  return found;
}

describe('a grid folded into one column where the panel is narrow', () => {
  it('is crushed by a cell that spans two of its columns, and not by one as wide as the grid', () => {
    const grid = (cell: string) =>
      `<div class="narrow:grid-cols-1 grid grid-cols-2"><input /><p class="${cell}"></p></div>`;

    expect(spansInFoldedGrids(grid('col-span-2'))).toEqual(['1: col-span-2']);
    expect(spansInFoldedGrids(grid('col-span-full'))).toEqual([]);
    expect(spansInFoldedGrids(grid('narrow:col-span-1 col-span-2'))).toEqual([]);
    expect(spansInFoldedGrids('<div class="narrow:grid-cols-1 grid"></div><p class="col-span-2"></p>')).toEqual([]);
  });

  it('has no such cell in any template', () => {
    const crushed = templatesUnder('src/app').flatMap((path) =>
      spansInFoldedGrids(readFileSync(path, 'utf8')).map((cell) => `${path}:${cell}`)
    );

    expect(crushed).toEqual([]);
  });
});
