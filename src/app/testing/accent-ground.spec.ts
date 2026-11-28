import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { readGlobalStyles } from '@axe/testing/global-styles';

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

interface OpeningTag {
  readonly line: number;
  readonly text: string;
}

/** The opening tags of a template, each read to the bracket that closes it, a bracket inside a quoted value passed over. */
function openingTagsOf(source: string): OpeningTag[] {
  const tags: OpeningTag[] = [];
  const opening = /<[a-zA-Z][\w-]*/g;
  for (let match = opening.exec(source); match; match = opening.exec(source)) {
    let at = match.index + match[0].length;
    let quote = '';
    for (; at < source.length; at++) {
      const char = source[at];
      if (quote) {
        if (char === quote) quote = '';
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (char === '>') {
        break;
      }
    }
    tags.push({ line: source.slice(0, match.index).split('\n').length, text: source.slice(match.index, at + 1) });
    opening.lastIndex = at + 1;
  }
  return tags;
}

/** The classes an element is given: those it always wears, those bound to a condition, and those written inside an expression. */
interface ElementClasses {
  readonly always: readonly string[];
  readonly bound: readonly { name: string; when: string }[];
  readonly written: readonly (readonly string[])[];
}

function classesOf(tag: string): ElementClasses {
  const always = [...tag.matchAll(/(?<![[\w.-])class="([^"]*)"/g)].flatMap((match) => match[1].split(/\s+/));
  const bound = [...tag.matchAll(/\[class\.([^\]]+)\]="([^"]*)"/g)].map((match) => ({
    name: match[1],
    when: match[2].replace(/\s+/g, ''),
  }));
  const written = [...tag.matchAll(/\[(?:class|ngClass)\]="([^"]*)"/g)].flatMap((match) =>
    [...match[1].matchAll(/'([^']*)'/g)].map((literal) => literal[1].split(/\s+/))
  );
  return { always: always.filter(Boolean), bound, written };
}

/** A class split into the condition it is worn under, such as `hover`, and the utility itself. */
function partsOf(name: string): { under: string; utility: string } {
  const bare = name.replace(/!$/, '');
  const cut = bare.lastIndexOf(':');
  return cut < 0 ? { under: '', utility: bare } : { under: bare.slice(0, cut), utility: bare.slice(cut + 1) };
}

const LETTERING =
  /^text-(?:white|black|inherit|current|transparent|ui-[a-z-]+|\[#[0-9a-fA-F]+\]|[a-z]+-\d{2,3})(?:\/\d+)?$/;
const WHITE_GROUNDS = new Set(['bg-ui-accent-solid', 'bg-ui-accent-solid-hover']);
const PLAIN_GROUNDS = new Set(['bg-ui-accent', 'bg-ui-accent-hover']);

function isWhiteUnder(name: string, under: string): boolean {
  const parts = partsOf(name);
  return parts.utility === 'text-white' && (parts.under === '' || parts.under === under);
}

/**
 * What is wrong with the way one element fills itself with the accent, by the rule the stylesheet
 * writes beside its tokens: whatever is lettered on the accent is filled with the ground made for
 * white lettering and written in white, and the accent itself is kept for marks that carry none.
 */
function faultsOf(classes: ElementClasses): string[] {
  const faults: string[] = [];

  for (const name of classes.always) {
    const { under, utility } = partsOf(name);
    if (WHITE_GROUNDS.has(utility) && !classes.always.some((other) => isWhiteUnder(other, under))) {
      faults.push(`${name} is not lettered in white`);
    }
    if (utility === 'bg-ui-accent-hover') faults.push(`${name} fills with a colour no lettering is held to read on`);
    if (utility === 'bg-ui-accent') {
      const lettered = classes.always.filter((other) => {
        const parts = partsOf(other);
        return LETTERING.test(parts.utility) && (parts.under === '' || parts.under === under);
      });
      if (lettered.length > 0) faults.push(`${name} is lettered (${lettered.join(' ')})`);
    }
  }

  for (const { name, when } of classes.bound) {
    const { utility } = partsOf(name);
    const sameCondition = classes.bound.filter((other) => other.when === when).map((other) => other.name);
    if (WHITE_GROUNDS.has(utility)) {
      const white = [...classes.always, ...sameCondition].some((other) => isWhiteUnder(other, ''));
      if (!white) faults.push(`[class.${name}] is not lettered in white`);
    }
    if (PLAIN_GROUNDS.has(utility) && sameCondition.some((other) => LETTERING.test(partsOf(other).utility))) {
      faults.push(`[class.${name}] is lettered`);
    }
  }

  for (const literal of classes.written) faults.push(...faultsOfWritten(literal, classes.always));
  return faults;
}

/** The same, for classes written together in one string: a literal in a template's expression, or in a component. */
function faultsOfWritten(literal: readonly string[], always: readonly string[] = []): string[] {
  const faults: string[] = [];
  for (const name of literal) {
    const { under, utility } = partsOf(name);
    if (WHITE_GROUNDS.has(utility) && ![...literal, ...always].some((other) => isWhiteUnder(other, under))) {
      faults.push(`'${name}' is not lettered in white`);
    }
    if (PLAIN_GROUNDS.has(utility) && literal.some((other) => LETTERING.test(partsOf(other).utility))) {
      faults.push(`'${name}' is lettered`);
    }
  }
  return faults;
}

describe('grounds filled with the accent', () => {
  const sources = sourcesUnder(APP).map((path) => ({ path, text: readFileSync(path, 'utf8') }));

  it('reads the app’s templates and components', () => {
    expect(sources.filter(({ path }) => path.endsWith('.html')).length).toBeGreaterThan(200);
  });

  it('are named only by the names the stylesheet gives a colour, so none fills or letters with nothing', () => {
    const named = new Set(
      [...readGlobalStyles().matchAll(/--color-ui-((?:[a-z]+-)*accent(?:-[a-z]+)*):/g)].map((m) => m[1])
    );
    expect(named.has('accent-solid') && named.has('accent-solid-hover')).toBe(true);

    const asked = /(?<![\w-])[a-z][a-z-]*?-ui-((?:[a-z]+-)*accent(?:-[a-z]+)*)(?![\w-])/g;
    const unknown = sources.flatMap(({ path, text }) =>
      [...text.matchAll(asked)].filter((match) => !named.has(match[1])).map((match) => `${path}: ${match[0]}`)
    );

    expect(unknown).toEqual([]);
  });

  it('carry white lettering on the ground made for it, and no lettering on the accent itself', () => {
    const faults = sources.flatMap(({ path, text }) => {
      if (path.endsWith('.html')) {
        return openingTagsOf(text)
          .filter((tag) => tag.text.includes('bg-ui-accent'))
          .flatMap((tag) => faultsOf(classesOf(tag.text)).map((fault) => `${path}:${tag.line} ${fault}`));
      }
      return [...text.matchAll(/'([^'\n]*bg-ui-accent[^'\n]*)'/g)].flatMap((match) =>
        faultsOfWritten(match[1].split(/\s+/)).map((fault) => `${path} ${fault}`)
      );
    });

    expect(faults).toEqual([]);
  });

  describe('the reading of one element', () => {
    const read = (tag: string) => faultsOf(classesOf(tag));

    it('passes a button filled for white lettering and written in white, under the pointer as well', () => {
      expect(read('<button class="bg-ui-accent-solid hover:bg-ui-accent-solid-hover text-white">')).toEqual([]);
      expect(read('<button class="text-ui-accent hover:bg-ui-accent-solid hover:text-white">')).toEqual([]);
    });

    it('passes a mark filled with the accent that carries no lettering', () => {
      expect(read('<span class="bg-ui-accent size-2 rounded-full">')).toEqual([]);
      expect(read('<span class="bg-ui-input" [class.bg-ui-accent!]="on()">')).toEqual([]);
    });

    it('faults lettering written on the accent itself, in whatever colour', () => {
      expect(read('<button class="bg-ui-accent text-black">')).toHaveLength(1);
      expect(read('<button class="bg-ui-accent text-ui-text">')).toHaveLength(1);
      expect(read('<button [class.bg-ui-accent!]="on()" [class.text-white!]="on()">')).toHaveLength(1);
    });

    it('faults a ground for white lettering that is written in another colour or in none', () => {
      expect(read('<button class="bg-ui-accent-solid text-ui-text">')).toHaveLength(1);
      expect(read('<button class="bg-ui-accent-solid">')).toHaveLength(1);
      expect(read('<button class="text-ui-accent hover:bg-ui-accent-solid">')).toHaveLength(1);
      expect(read('<button [class.bg-ui-accent-solid]="on()" [class.text-white]="off()">')).toHaveLength(1);
    });

    it('faults the lighter accent used as a ground under the pointer', () => {
      expect(read('<button class="bg-ui-accent-solid hover:bg-ui-accent-hover text-white">')).toHaveLength(1);
    });

    it('reads classes written inside an expression together, each string by itself', () => {
      expect(read(`<button [class]="on() ? 'bg-ui-accent-solid text-white' : 'text-ui-muted'">`)).toEqual([]);
      expect(read(`<button [class]="on() ? 'bg-ui-accent-solid' : 'text-white'">`)).toHaveLength(1);
    });
  });
});
