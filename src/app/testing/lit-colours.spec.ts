import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function templatesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return templatesUnder(path);
    return path.endsWith('.html') ? [path] : [];
  });
}

/** What a class colours, `text`, `bg` or `border`, or null for one that sets no colour. */
function colouredBy(name: string): string | null {
  return (
    /^(text|bg|border)-(?:ui-[a-z-]+|[a-z]+-\d{2,3}|white|black|transparent|\(--[\w-]+\))(?:\/\d+)?!?$/.exec(
      name
    )?.[1] ?? null
  );
}

/**
 * The colours bound to a state that stand beside one of the same kind always worn: the stylesheet, not
 * the template, says which of the two is drawn, and the one bound gives way as often as not. It is to
 * be marked as the stronger (`[class.text-ui-accent!]`).
 */
function beatenColoursIn(source: string): string[] {
  return [...source.matchAll(/<[a-z][\w-]*\b(?:[^>"]|"[^"]*")*>/g)].flatMap(({ 0: tag, index }) => {
    const worn = [...tag.matchAll(/(?<![\w.[-])class="([^"]*)"/g)]
      .flatMap((held) => held[1].split(/\s+/))
      .map(colouredBy);
    return [...tag.matchAll(/\[class\.([^\]]+)\]="/g)]
      .map((held) => held[1])
      .filter((name) => !name.endsWith('!') && colouredBy(name) !== null && worn.includes(colouredBy(name)))
      .map((name) => `${source.slice(0, index).split('\n').length}: ${name}`);
  });
}

describe('the colour a state is shown in', () => {
  it('is told where it may give way to the colour always worn, and not where it is the stronger or stands alone', () => {
    const drawn = (bound: string) =>
      beatenColoursIn(`<li class="text-ui-muted border" [class.${bound}]="on > 0"></li>`);

    expect(drawn('text-ui-accent')).toEqual(['1: text-ui-accent']);
    expect(drawn('text-ui-accent!')).toEqual([]);
    expect(drawn('border-ui-accent')).toEqual([]);
    expect(drawn('text-[11px]')).toEqual([]);
  });

  it('is the stronger in every template', () => {
    const beaten = templatesUnder('src/app').flatMap((path) =>
      beatenColoursIn(readFileSync(path, 'utf8')).map((colour) => `${path}:${colour}`)
    );

    expect(beaten).toEqual([]);
  });
});
