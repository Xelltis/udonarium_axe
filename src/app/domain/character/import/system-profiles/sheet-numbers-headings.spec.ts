import { SheetLayout } from '@axe/domain/character/import/sheet-layout';
import { SheetNumbers } from '@axe/domain/character/import/sheet-numbers';
import { APPSPOT_NUMBERS } from '@axe/domain/character/import/system-profiles/appspot-numbers';
import { CHARASHEET_NUMBERS } from '@axe/domain/character/import/system-profiles/charasheet-numbers';
import {
  appspotLayout,
  charasheetLayout,
  loadSheetLayouts,
  ytsheetLayout,
} from '@axe/domain/character/import/system-profiles/sheet-layouts';
import { YTSHEET_NUMBERS } from '@axe/domain/character/import/system-profiles/ytsheet-numbers';

/** What a page calls the row of a table that holds what the piece ends up with, rather than what went into it. */
const TOTALS =
  /合計|総計|小計|^能力値|^能力基本値|能力値ボーナス|能力ボーナス|判定値|成功率|目標値|基礎値|ダイスプール|セーヴ|セービング|戦闘能力値|変形前|悪魔化時|集中|持久|反射|悪魔化|現在値|現値|最大値|元値|装備込/;

/** Names of ours that shorten or tell apart the words of a page, by those words. */
const SAME: Readonly<Record<string, string>> = {
  B: 'ボーナス',
  魔力: '魔力',
  侵蝕率: '侵蝕',
  行動値: '行動',
  戦闘移動: '移動',
  エナジー: 'EN',
  耐久力: '耐久',
  意志: '意思',
  盾受け: '盾',
  生命抵抗: '生命抵抗',
  イニシアチブ: 'IN値',
  レベル: 'Lv',
};

const letters = (words: string): Set<string> => new Set([...words.replace(/[\s()（）・/]/g, '')]);

/** Whether a name shares letters with the words of the page, or stands for some of them. */
function isSaidOn(page: string, name: string): boolean {
  if (Object.entries(SAME).some(([ours, theirs]) => name.includes(ours) && page.includes(theirs))) return true;
  if (name.includes('レベル') && /level/i.test(page)) return true;
  const onPage = letters(page);
  return [...letters(name)].some((letter) => onPage.has(letter));
}

interface Heading {
  readonly words: string;
  readonly row: string | null;
}

function headingsOf(layout: SheetLayout): Map<string, Heading> {
  const headings = new Map<string, Heading>();
  for (const block of layout) {
    for (const [key, words] of Object.entries({ ...block.fields, ...block.list }))
      headings.set(key, { words: `${block.title} ${words}`, row: null });
    for (const [key, [row, column]] of Object.entries(block.grid ?? {}))
      headings.set(key, { words: `${row} ${column}`, row });
  }
  return headings;
}

const keysOf = (numbers: SheetNumbers): [name: string, key: string][] => [
  ...Object.entries(numbers.spent ?? {}).flatMap(([name, keys]) =>
    (typeof keys === 'string' ? [keys] : [...keys]).map((key): [string, string] => [name, key])
  ),
  ...Object.entries({ ...numbers.values, ...numbers.some }),
];

/** Numbers whose words stand on the page where the reading of its tables does not reach, checked there by eye. */
const SEEN_ON_PAGE: Readonly<Record<string, readonly string[]>> = {
  mglg: ['magic.value'],
  smbl: ['hitpoint.total'],
  swordworld2: ['mamono_chishiki'],
  utakaze: ['N_Yuuki', 'N_Chie', 'N_Aijou', 'N_Kibou'],
};

describe('the numbers of a system against the headings of its page', () => {
  beforeAll(() => loadSheetLayouts());

  it.each(Object.keys(CHARASHEET_NUMBERS))('calls every number of %s at the archive what the page calls it', (game) => {
    const headings = headingsOf(charasheetLayout(game)!);
    const wrong = keysOf(CHARASHEET_NUMBERS[game])
      .filter(([, key]) => !SEEN_ON_PAGE[game]?.includes(key))
      .filter(([name, key]) => {
        const heading = headings.get(key);
        return !heading || !isSaidOn(heading.words, name) || (heading.row !== null && !TOTALS.test(heading.words));
      })
      .map(([name, key]) => `${name}: ${key} (${headings.get(key)?.words ?? 'not on the page'})`);

    expect(wrong).toEqual([]);
  });

  it.each(Object.keys(APPSPOT_NUMBERS))('calls every number of %s at the warehouse what the page calls it', (slug) => {
    const headings = headingsOf(appspotLayout(slug)!);
    const wrong = keysOf(APPSPOT_NUMBERS[slug])
      .filter(([, key]) => !SEEN_ON_PAGE[slug]?.includes(key))
      .filter(([name, key]) => {
        const heading = headings.get(key);
        // A pair of what is left and its most may be headed by nothing but those two words.
        return !heading || !(isSaidOn(heading.words, name) || /現在値|最大値|^値$|成功率|Lv/.test(heading.words));
      })
      .map(([name, key]) => `${name}: ${key} (${headings.get(key)?.words ?? 'not on the page'})`);

    expect(wrong).toEqual([]);
  });

  it.each(Object.keys(YTSHEET_NUMBERS))('has the page of %s at the sheet service', (system) => {
    expect(ytsheetLayout(system)?.length ?? 0).toBeGreaterThan(0);
  });
});
