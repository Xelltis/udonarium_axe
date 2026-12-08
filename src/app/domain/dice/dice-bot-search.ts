import { foldForSearch } from '@axe/core/util/search-fold';

/** What a dice bot can be found by, as the catalog of game systems lists it. */
export interface DiceBotSearchable {
  /** The id the dice library knows it by, such as `SwordWorld2.5`. */
  readonly id: string;
  /** The name it is listed under. */
  readonly name: string;
  /** The reading in kana the dice library sorts its catalog by. */
  readonly sortKey?: string;
}

/** Everything that is neither a letter nor a digit: spaces, and marks such as `.`, `-`, `:` and `・`. */
const NOT_A_LETTER = /[^\p{L}\p{N}]/gu;

/** The marks that voice a kana, which a reading in the catalog leaves off. */
const VOICING_MARKS = /[\u3099\u309a]/g;

const SMALL_KANA = 'ぁぃぅぇぉっゃゅょゎゕゖ';
const LARGE_KANA = 'あいうえおつやゆよわかけ';

/** The kana that end in each vowel, a row to a vowel. */
const VOWEL_ROWS: readonly (readonly [vowel: string, row: string])[] = [
  ['あ', 'あかさたなはまやらわ'],
  ['い', 'いきしちにひみり'],
  ['う', 'うくすつぬふむゆる'],
  ['え', 'えけせてねへめれ'],
  ['お', 'おこそとのほもよろを'],
];

const LONG_SOUND = 'ー';

/** The texts of a dice bot as a search compares them, worked out once rather than at every key typed. */
interface FoldedDiceBot {
  /** Its name, its id and its id's capitals. */
  readonly words: readonly string[];
  readonly reading: string;
}

const foldedBots = new WeakMap<DiceBotSearchable, FoldedDiceBot>();

/** A text as a dice bot search compares it: folded as every search folds it, with spaces and marks left out. */
function comparable(text: string): string {
  return foldForSearch(text).replace(NOT_A_LETTER, '');
}

function vowelOf(kana: string): string | null {
  return VOWEL_ROWS.find(([, row]) => row.includes(kana))?.[0] ?? null;
}

/**
 * A text written the way the catalog writes a reading: kana without their voicing marks, small kana
 * as large ones, and a long sound as the vowel it draws out, so that `ソード` reads as `そおと`.
 */
function asReading(text: string): string {
  const plain = comparable(text).normalize('NFD').replace(VOICING_MARKS, '').normalize('NFC');
  let reading = '';
  for (const unit of plain) {
    const small = SMALL_KANA.indexOf(unit);
    const kana = small < 0 ? unit : LARGE_KANA[small];
    reading += kana === LONG_SOUND ? (vowelOf(reading.slice(-1)) ?? kana) : kana;
  }
  return reading;
}

/** The capitals of an id with whatever is not a small letter between them, as `SwordWorld2.5` gives `SW2.5`. */
function initialsOf(id: string): string {
  return id.replace(/[a-z]+/g, '');
}

function foldedOf(bot: DiceBotSearchable): FoldedDiceBot {
  const known = foldedBots.get(bot);
  if (known) return known;
  const folded: FoldedDiceBot = {
    words: [comparable(bot.name), comparable(bot.id), comparable(initialsOf(bot.id))],
    reading: asReading(bot.sortKey ?? ''),
  };
  foldedBots.set(bot, folded);
  return folded;
}

/**
 * Whether a dice bot answers what was typed into the box it is chosen in: its name, its id, its
 * id's capitals or its reading holds what was typed.
 *
 * Widths, cases and the two kinds of kana are read as the same, as every search reads them, and
 * spaces and marks are left out on both sides, so that `ＳＷ２．５` finds `SwordWorld2.5`. The
 * reading is compared as the catalog writes one, so that `つるぎ` finds a system sorted under
 * `つるき`. What is nothing but spaces and marks finds every dice bot. The arguments come in the
 * order a select hands them to a search of its own.
 */
export function matchesDiceBotSearch(term: string, bot: DiceBotSearchable): boolean {
  const asked = comparable(term);
  if (asked.length < 1) return true;
  const folded = foldedOf(bot);
  return folded.words.some((word) => word.includes(asked)) || folded.reading.includes(asReading(term));
}
