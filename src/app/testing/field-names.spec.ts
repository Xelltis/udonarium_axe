import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** The fields named by what stands around them, each with where its name is. */
const NAMED_FROM_OUTSIDE: Readonly<Record<string, string>> = {
  'minigame-stake-select.component.html': 'the label each panel puts around the picker',
};

function templatesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return templatesUnder(path);
    return path.endsWith('.html') ? [path] : [];
  });
}

/**
 * The fields of a template a reader hears no name for: neither one of their own, nor a hint, nor a label. The
 * field of an `ng-select` stands inside it, and hears only what is handed on to it: a hint is drawn beside it.
 */
function namelessFieldsIn(source: string): string[] {
  const written = source.replace(/<!--[\s\S]*?-->/g, (note) => note.replace(/[^\n]/g, ' '));
  return [...written.matchAll(/<(?:input|select|textarea|ng-select)\b(?:[^>"]|"[^"]*")*>/g)]
    .filter(({ 0: tag, index }) => {
      const said = tag.startsWith('<ng-select') ? /\bariaLabel\b|\blabelForId\b/ : /aria-label|\btitle\b|placeholder/;
      if (said.test(tag) || /type="(?:hidden|file)"/.test(tag)) return false;
      const before = written.slice(0, index);
      if (before.lastIndexOf('<label') > before.lastIndexOf('</label')) return false;
      const id = /(?:\bid|\[(?:attr\.)?id\])="([^"]*)"/.exec(tag)?.[1];
      return id === undefined || !new RegExp(`[fF]or\\]?="${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(written);
    })
    .map(
      ({ 0: tag, index }) => `${written.slice(0, index).split('\n').length}: ${tag.replace(/\s+/g, ' ').slice(0, 90)}`
    );
}

describe('the name of a field', () => {
  it('is heard where the field says it, hints at it, or stands in or beside a label', () => {
    expect(
      namelessFieldsIn('<input [attr.aria-label]="name" /><input placeholder="URL" /><input title="URL" />')
    ).toEqual([]);
    expect(namelessFieldsIn('<label><input type="checkbox" />Tile</label>')).toEqual([]);
    expect(namelessFieldsIn('<label for="wide">Width</label><input id="wide" />')).toEqual([]);
    expect(namelessFieldsIn('<label [for]="at">Width</label><input [id]="at" />')).toEqual([]);
  });

  it('is not heard where words only stand beside the field, or its label is another’s', () => {
    expect(namelessFieldsIn('<span>Width</span>\n<input type="number" />')).toEqual(['2: <input type="number" />']);
    expect(namelessFieldsIn('<label for="tall">Height</label><input id="wide" />')).toHaveLength(1);
    expect(namelessFieldsIn('<label>Width</label><select [value]="a > b"></select>')).toHaveLength(1);
    expect(namelessFieldsIn('<ng-select placeholder="Track" title="Track"></ng-select>')).toHaveLength(1);
  });

  it('is given to every field of every template', () => {
    const nameless = templatesUnder('src/app')
      .filter((path) => !(path.split(/[\\/]/).at(-1)! in NAMED_FROM_OUTSIDE))
      .flatMap((path) => namelessFieldsIn(readFileSync(path, 'utf8')).map((field) => `${path}:${field}`));

    expect(nameless).toEqual([]);
  });
});
