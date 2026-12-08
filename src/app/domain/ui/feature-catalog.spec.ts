import { existsSync, readFileSync } from 'node:fs';

import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  FEATURE_CATALOG,
  FEATURE_SECTIONS,
  featureEntriesIn,
  featureEntryOf,
  featureSectionKey,
  featureTextKey,
  MANUAL_URL,
  manualPageOf,
  manualUrlOf,
} from '@axe/domain/ui/feature-catalog';
import { canIconFontDraw } from '@axe/domain/ui/icon-font';
import { KEYBOARD_SHORTCUTS } from '@axe/domain/ui/keyboard-shortcuts';
import { isAudienceOffered, MENU_COMMANDS, MenuAudience, menuCommandOf } from '@axe/domain/ui/menu-command';
import { seatOf } from '@axe/testing/menu-seat';

const LANGUAGES = ['ja', 'en', 'ko'];

function dictionary(language: string): Record<string, unknown> {
  return JSON.parse(readFileSync(`src/assets/i18n/${language}.json`, 'utf-8'));
}

function lookup(tree: Record<string, unknown>, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => {
    return typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[part] : undefined;
  }, tree);
}

/** The pages the manual's sidebar lists, by the name each is linked by. */
function manualPages(): string[] {
  const config = readFileSync('website/.vitepress/config.ts', 'utf-8');
  return [...new Set([...config.matchAll(/link: '\/manual\/([a-z0-9-]+)'/g)].map((match) => match[1]))];
}

interface Heading {
  text: string;
  id: string | null;
}

function headingsOf(page: string): Heading[] {
  const lines = readFileSync(`website/manual/${page}.md`, 'utf-8').split('\n');
  return lines.flatMap((line) => {
    const match = /^#{2,4} (.+?)(?: \{#([^}]+)\})?\s*$/.exec(line);
    return match ? [{ text: match[1], id: match[2] ?? null }] : [];
  });
}

/**
 * A heading the site gives the id it is written as: Japanese and small letters only, since the site
 * lowers capitals and turns spaces and marks into hyphens, and a link written as the heading would
 * then miss it.
 */
const WRITTEN_AS_ITS_ID = /^(?!\d)[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー・a-z0-9]+$/u;

function headingStands(page: string, anchor: string): boolean {
  const headings = headingsOf(page);
  if (headings.some((heading) => heading.id === anchor)) return true;
  return WRITTEN_AS_ITS_ID.test(anchor) && headings.some((heading) => heading.id === null && heading.text === anchor);
}

const ROLE_OF: Record<Exclude<MenuAudience, 'anyone' | 'playing'>, PeerRole> = {
  player: PeerRole.Player,
  gameMaster: PeerRole.GameMaster,
  boardEditor: PeerRole.Player,
  maker: PeerRole.Player,
};

describe('the catalog of features', () => {
  it('tells every entry apart from every other', () => {
    const ids = FEATURE_CATALOG.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has something under every section', () => {
    for (const section of FEATURE_SECTIONS) expect(featureEntriesIn(section).length, section).toBeGreaterThan(0);
  });

  it('finds an entry by its name, and nothing by a name it does not list', () => {
    expect(featureEntryOf('range')?.section).toBe('tableObjects');
    expect(featureEntryOf('noSuchThing')).toBeNull();
  });

  it('can draw the mark of every entry', () => {
    expect(FEATURE_CATALOG.filter((entry) => !canIconFontDraw(entry.icon)).map((entry) => entry.id)).toEqual([]);
  });

  describe('against the menus', () => {
    it('lists every menu command but the chat tools, so nothing a menu can do is missing from the guide', () => {
      const listed = new Set(FEATURE_CATALOG.flatMap((entry) => entry.commands));
      const missing = MENU_COMMANDS.filter((command) => command.action.kind !== 'chatTool')
        .map((command) => command.key)
        .filter((key) => !listed.has(key));

      expect(missing).toEqual([]);
    });

    it('names only commands the menus have, each under one entry', () => {
      const named = FEATURE_CATALOG.flatMap((entry) => entry.commands);

      expect(named.filter((key) => menuCommandOf(key) === null)).toEqual([]);
      expect(named.filter((key) => menuCommandOf(key)?.action.kind === 'chatTool')).toEqual([]);
      expect(new Set(named).size).toBe(named.length);
    });

    it('offers the seat an entry is for one of its commands, or writes out another way to it', () => {
      const unreachable = FEATURE_CATALOG.filter((entry) => {
        if (entry.commands.length < 1 || entry.hasWay) return false;
        const role =
          entry.audience === 'anyone'
            ? PeerRole.Guest
            : entry.audience === 'playing'
              ? PeerRole.Player
              : ROLE_OF[entry.audience];
        return !entry.commands.some((key) => isAudienceOffered(menuCommandOf(key)!.audience, seatOf(role)));
      });

      expect(unreachable.map((entry) => entry.id)).toEqual([]);
    });

    it('writes out the way to every entry that has nothing to press', () => {
      const pressable = (key: string) => menuCommandOf(key)?.action.kind !== 'custom';
      const stranded = FEATURE_CATALOG.filter((entry) => !entry.commands.some(pressable) && !entry.hasWay);

      expect(stranded.map((entry) => entry.id)).toEqual([]);
    });
  });

  describe('against the list of keys', () => {
    it('names only keys the list has', () => {
      const lost = FEATURE_CATALOG.filter((entry) => {
        const named = entry.shortcut;
        return named && !KEYBOARD_SHORTCUTS.some((line) => line.scope === named.scope && line.id === named.id);
      });

      expect(lost.map((entry) => entry.id)).toEqual([]);
    });
  });

  describe('against the manual', () => {
    it('lists every page of the manual, so nothing the manual explains is missing from the guide', () => {
      const listed = new Set(FEATURE_CATALOG.flatMap((entry) => (entry.manual ? [manualPageOf(entry.manual)] : [])));

      expect(manualPages().filter((page) => !listed.has(page))).toEqual([]);
    });

    it('links only to pages the manual has', () => {
      const lost = FEATURE_CATALOG.filter(
        (entry) => entry.manual && !existsSync(`website/manual/${manualPageOf(entry.manual)}.md`)
      );

      expect(lost.map((entry) => entry.id)).toEqual([]);
    });

    it('links only to headings that stand on their page under the id the link names', () => {
      const lost = FEATURE_CATALOG.filter((entry) => {
        const [page, anchor] = (entry.manual ?? '').split('#');
        return anchor !== undefined && !headingStands(page, anchor);
      });

      expect(lost.map((entry) => entry.manual)).toEqual([]);
    });

    it('writes the address of a page, with its heading where it names one', () => {
      expect(manualUrlOf(featureEntryOf('range')!)).toBe(`${MANUAL_URL}range`);
      expect(manualUrlOf(featureEntryOf('bookmarks')!)).toBe(`${MANUAL_URL}chat#${encodeURIComponent('しおり')}`);
      expect(manualUrlOf({ ...featureEntryOf('range')!, manual: null })).toBeNull();
    });

    it('links every entry to the page that explains it, so no feature is left without one', () => {
      expect(FEATURE_CATALOG.filter((entry) => entry.manual === null).map((entry) => entry.id)).toEqual([]);
    });
  });

  for (const language of LANGUAGES) {
    describe(`in ${language}`, () => {
      const tree = dictionary(language);
      const written = (key: string) => typeof lookup(tree, key) === 'string' && lookup(tree, key) !== '';

      it('names every section', () => {
        expect(FEATURE_SECTIONS.map(featureSectionKey).filter((key) => !written(key))).toEqual([]);
      });

      it('names every entry, says what it is for and what else it is found by', () => {
        const missing = FEATURE_CATALOG.flatMap((entry) =>
          (['name', 'summary', 'keywords'] as const).map((text) => featureTextKey(entry.id, text))
        ).filter((key) => !written(key));

        expect(missing).toEqual([]);
      });

      it('writes a way to exactly the entries that say they have one', () => {
        const wrong = FEATURE_CATALOG.filter((entry) => written(featureTextKey(entry.id, 'way')) !== entry.hasWay);

        expect(wrong.map((entry) => entry.id)).toEqual([]);
      });

      it('writes texts for no entry the catalog has dropped', () => {
        const held = Object.keys(lookup(tree, 'feature.featureGuide.entry') as Record<string, unknown>);

        expect(held.filter((id) => featureEntryOf(id) === null)).toEqual([]);
      });
    });
  }
});
