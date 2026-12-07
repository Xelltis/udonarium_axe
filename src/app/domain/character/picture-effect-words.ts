import {
  PICTURE_EFFECT_FAMILIES,
  PICTURE_EFFECT_KINDS,
  pictureEffect,
  type PictureEffectFamily,
  pictureEffectFamilyOf,
  type PictureEffectKind,
  pictureEffectPresetCode,
  type PictureEffectPresetId,
  readPictureEffects,
  readPictureEffectWord,
  withPictureEffect,
  writePictureEffects,
} from '@axe/domain/character/picture-effect';
import type { StatusAilment } from '@axe/domain/character/status-ailment';
import type { ChatTagLanguage } from '@axe/domain/chat/chat-decoration';

/**
 * The words the effects on a piece's picture are asked for by, outside the screens that pick them:
 * in a line of chat, `《見た目:毒》`, and in what a hotbar slot or an AI hands over.
 */

/**
 * A change asked of the effects laid on a piece's picture: every one taken off; those a code names
 * laid in place of all of them; one kind put in place of the one of its family; or the one of a
 * family taken off.
 */
export type PictureEffectChange =
  | { readonly kind: 'clear' }
  | { readonly kind: 'lay'; readonly code: string }
  | { readonly kind: 'pick'; readonly effect: PictureEffectKind }
  | { readonly kind: 'drop'; readonly family: PictureEffectFamily };

/** A change that takes in every family at once: every effect taken off, or those a code names laid in place of all. */
export type PictureEffectWholeChange = Extract<PictureEffectChange, { readonly kind: 'clear' | 'lay' }>;

/**
 * The code of the effects laid on a picture once a change is made to those of a code: none where
 * every one is taken off; those a code names in place of all of them; for a kind, that kind in place
 * of the one of its family, in its own colour, or in the colour it was given where it is on already,
 * the other families kept; and for a family, its effect taken off and the others kept. What a later
 * version laid that this one does not know is kept, but where every one is taken off.
 *
 * Every way of changing them comes here: the panel, a menu, a hotbar slot, an AI and a line of chat.
 */
export function pictureEffectsChangedBy(code: unknown, change: PictureEffectChange): string {
  const effects = readPictureEffects(code);
  switch (change.kind) {
    case 'clear':
      return '';
    case 'lay':
      return writePictureEffects(readPictureEffects(change.code), code);
    case 'pick':
      return writePictureEffects(
        effects.some((effect) => effect.kind === change.effect)
          ? effects
          : withPictureEffect(effects, pictureEffect(change.effect)),
        code
      );
    case 'drop':
      return writePictureEffects(
        effects.filter((effect) => pictureEffectFamilyOf(effect.kind) !== change.family),
        code
      );
  }
}

/**
 * The names each state of `PICTURE_EFFECT_PRESETS` is asked for by, beside its id: the name the menus
 * give it in Japanese, English and Korean, so that a palette written in one language reads alike in a
 * room where the screens speak another.
 */
export const PICTURE_EFFECT_PRESET_WORDS: Readonly<Record<PictureEffectPresetId, readonly string[]>> = {
  poison: ['毒', 'Poison', '독'],
  bleeding: ['出血', 'Bleeding', '출혈'],
  burning: ['燃焼', 'Burning', '연소'],
  paralysis: ['麻痺', 'Paralysis', '마비'],
  sleep: ['睡眠', 'Sleep', '수면'],
  petrified: ['石化', 'Petrified', '석화'],
  confusion: ['混乱', 'Confusion', '혼란'],
  charm: ['魅了', 'Charm', '매료'],
  fear: ['恐怖', 'Fear', '공포'],
  blind: ['暗闇', 'Blind', '암흑'],
  silence: ['沈黙', 'Silence', '침묵'],
  slow: ['鈍足', 'Slow', '둔화'],
  dying: ['瀕死', 'Dying', '빈사'],
  invisible: ['透明化', 'Invisible', '투명화'],
  excited: ['興奮', 'Excited', '흥분'],
  floating: ['浮遊', 'Floating', '부유'],
  unidentified: ['正体不明', 'Unidentified', '정체불명'],
  blessed: ['祝福', 'Blessed', '축복'],
};

/**
 * The names each kind of effect is asked for by, beside its id: the name the panel gives it in
 * Japanese, English and Korean. A kind asked for by name changes its family alone.
 */
export const PICTURE_EFFECT_KIND_WORDS: Readonly<Record<PictureEffectKind, readonly string[]>> = {
  tint: ['色を重ねる', 'Tint', '색 입히기'],
  mono: ['白黒', 'Black and white', '흑백'],
  sepia: ['セピア', 'Sepia', '세피아'],
  silhouette: ['影', 'Silhouette', '그림자'],
  dark: ['暗く', 'Darken', '어둡게'],
  invert: ['反転', 'Invert', '반전'],
  glow: ['光る縁', 'Glowing edge', '빛나는 테두리'],
  ghost: ['透ける', 'See-through', '비치게'],
  tremble: ['震える', 'Tremble', '떨림'],
  sway: ['揺れる', 'Sway', '흔들림'],
  float: ['浮く', 'Float', '떠오름'],
  pulse: ['脈打つ', 'Pulse', '맥동'],
  wobble: ['ふらつく', 'Stagger', '비틀거림'],
  hop: ['弾む', 'Bounce', '통통 튀기'],
  blink: ['点滅', 'Blink', '깜빡임'],
  flash: ['色の明滅', 'Colour flash', '색 깜빡임'],
  shine: ['縁の明滅', 'Edge flash', '테두리 깜빡임'],
};

/**
 * The names each family of effects is asked for by, beside its id: the heading the panel gives it
 * in Japanese, English and Korean. A family is named only to take its effect off, before a word of
 * having none and a colon, `動き:なし`, as the panel offers none under each heading.
 */
export const PICTURE_EFFECT_FAMILY_WORDS: Readonly<Record<PictureEffectFamily, readonly string[]>> = {
  color: ['色', 'Colour', '색'],
  glow: ['縁', 'Edge', '테두리'],
  fade: ['透け', 'Fade', '투명'],
  motion: ['動き', 'Motion', '움직임'],
  blink: ['明滅', 'Blink', '깜빡임'],
};

/**
 * The words that take every effect off in each language: the name the panel gives having none, and
 * the name the menu gives taking them off, in Japanese, English and Korean.
 */
const NONE_WORDS_OF_LANGUAGE: readonly (readonly [string, string])[] = [
  ['なし', '外す'],
  ['None', 'Remove'],
  ['없음', '해제'],
];

/** The words that take every effect off, in Japanese, English and Korean (see {@link NONE_WORDS_OF_LANGUAGE}). */
export const PICTURE_EFFECT_NONE_WORDS: readonly string[] = NONE_WORDS_OF_LANGUAGE.flat();

/** Where each language's name stands among the names of a state, a kind or a family. */
const NAME_OF_LANGUAGE: Readonly<Record<ChatTagLanguage, number>> = { ja: 0, en: 1, ko: 2 };

/**
 * The names a look token may be written with in a language, as they are offered to be written: the
 * states the room lists that have a look, the states, the kinds, each family taken off, `動き:なし`,
 * and having none, in the order they are read in. Each is read back as what it is offered for.
 */
export function pictureEffectNamesIn(language: ChatTagLanguage, roomStates: readonly RoomStateLook[]): string[] {
  const at = NAME_OF_LANGUAGE[language];
  const none = NONE_WORDS_OF_LANGUAGE[at][0];
  return [
    ...roomStates.filter((state) => readPictureEffects(state.look).length > 0).map((state) => state.name),
    ...Object.values(PICTURE_EFFECT_PRESET_WORDS).map((names) => names[at]),
    ...PICTURE_EFFECT_KINDS.map((kind) => PICTURE_EFFECT_KIND_WORDS[kind][at]),
    ...PICTURE_EFFECT_FAMILIES.map((family) => `${PICTURE_EFFECT_FAMILY_WORDS[family][at]}:${none}`),
    none,
  ];
}

/** What a word read alike in every room names: having none, a state, or a kind. */
export type PictureEffectFixedMeaning =
  | { readonly as: 'none' }
  | { readonly as: 'state'; readonly preset: PictureEffectPresetId }
  | { readonly as: 'kind'; readonly effect: PictureEffectKind };

/**
 * Every word read alike in every room, as it is looked up (in half width, lower case and single
 * spaces), with what it names, in the order they are looked up in: the words of having none, then
 * the states', then the kinds'. Where two are spelt alike, the first is read; no two that name
 * different things are spelt alike now, which a spec keeps.
 */
export const PICTURE_EFFECT_FIXED_WORDS: readonly {
  readonly word: string;
  readonly meaning: PictureEffectFixedMeaning;
}[] = [
  ...PICTURE_EFFECT_NONE_WORDS.map((word) => ({ word: keyOf(word), meaning: { as: 'none' } as const })),
  ...(Object.entries(PICTURE_EFFECT_PRESET_WORDS) as [PictureEffectPresetId, readonly string[]][]).flatMap(
    ([preset, names]) =>
      [preset, ...names].map((word) => ({ word: keyOf(word), meaning: { as: 'state', preset } as const }))
  ),
  ...PICTURE_EFFECT_KINDS.flatMap((effect) =>
    [effect, ...PICTURE_EFFECT_KIND_WORDS[effect]].map((word) => ({
      word: keyOf(word),
      meaning: { as: 'kind', effect } as const,
    }))
  ),
];

const FIXED_OF_WORD: ReadonlyMap<string, PictureEffectFixedMeaning> = new Map(
  [...PICTURE_EFFECT_FIXED_WORDS].reverse().map(({ word, meaning }) => [word, meaning])
);

/** Each word a family is named by, as it is looked up. */
const FAMILY_OF_WORD: ReadonlyMap<string, PictureEffectFamily> = new Map(
  PICTURE_EFFECT_FAMILIES.flatMap((family) =>
    [family, ...PICTURE_EFFECT_FAMILY_WORDS[family]].map((word) => [keyOf(word), family] as const)
  )
);

/** What a code's words come to, word by word. */
export interface PictureEffectCodeReading {
  /** The code of the effects read, each family once, as `writePictureEffects` writes it; empty for none. */
  readonly code: string;
  /** The words that name no effect this version knows, which are passed over. */
  readonly unread: readonly string[];
  /** The words naming an effect of a family a word before them named, which gives way to that one. */
  readonly repeated: readonly string[];
}

/**
 * Reads a code word by word, as `readPictureEffects` reads it (see `readPictureEffectWord`), telling
 * besides which words it passes over: those that name nothing it knows, and those of a family an
 * earlier word took, which is what keeps two blinks, or a blink and a flash, from going on one
 * picture together. A family's having none, `motion:none`, is read, and takes its family.
 */
export function readPictureEffectCode(code: string): PictureEffectCodeReading {
  const unread: string[] = [];
  const repeated: string[] = [];
  const taken = new Set<PictureEffectFamily>();
  for (const word of code.split(/\s+/).filter((one) => one.length > 0)) {
    const read = readPictureEffectWord(word);
    if (!read) unread.push(word);
    else if (taken.has(read.family)) repeated.push(word);
    else taken.add(read.family);
  }
  return { code: writePictureEffects(readPictureEffects(code)), unread, repeated };
}

/** A state the room lists, by the name a look token may give it, with the look it is given. */
export type RoomStateLook = Pick<StatusAilment, 'name' | 'look'>;

/** What the words of a look token ask of a piece's picture, and what of them is passed over. */
export type PictureEffectAsk =
  | {
      readonly kind: 'change';
      readonly change: PictureEffectChange;
      /** The words of a code that name nothing it knows; empty for words read as a name. */
      readonly unread: readonly string[];
      /** The words of a code of a family an earlier word took; empty for words read as a name. */
      readonly repeated: readonly string[];
      /**
       * Which of two things spelt alike the words were read as, where a state the room lists that has
       * a look shares its name with a word read alike in every room and the two ask for different
       * things: `'room'` for the room's state, which a state's or a kind's name gives way to, and
       * `'fixed'` for a word of having none, which no state of the room takes the place of. Null
       * where nothing else is spelt so.
       */
      readonly sharedName: 'room' | 'fixed' | null;
    }
  /** The name of a state the room lists that has no look this version draws, and is nothing else. */
  | { readonly kind: 'lookless' }
  | { readonly kind: 'unknown' };

/**
 * What the words of a look token, `《見た目:毒》`, ask of a piece's picture, read in either width and
 * either case, in this order:
 *
 * 1. a word of having none (see {@link PICTURE_EFFECT_NONE_WORDS}) takes every effect off;
 * 2. a family's name, a colon and a word of having none, `動き:なし`, takes that family's off;
 * 3. the name of a state the room lists that has a look lays that look in place of every effect;
 * 4. the name of a state of `PICTURE_EFFECT_PRESETS` (see {@link PICTURE_EFFECT_PRESET_WORDS}) lays
 *    its effects in place of every effect;
 * 5. the name of a kind (see {@link PICTURE_EFFECT_KIND_WORDS}) puts it in place of the one of its
 *    family and keeps the other families;
 * 6. a code lays the effects it names in place of every effect.
 *
 * The room's states come before the names read alike in every room, so that a state the room gives
 * a look of its own is laid by its name as the table shows it on the pieces wearing it, as a buff
 * is laid by its name as the room keeps it; a state with no look stands aside for them. Words that
 * name none of these lay nothing.
 */
export function pictureEffectAskedBy(words: string, roomStates: readonly RoomStateLook[]): PictureEffectAsk {
  const read = words.normalize('NFKC').trim();
  const key = keyOf(read);
  const fixed = FIXED_OF_WORD.get(key);
  const named = roomStates.filter((state) => keyOf(state.name) === key);
  const room = named.find((state) => readPictureEffects(state.look).length > 0);
  if (fixed?.as === 'none') return changed({ kind: 'clear' }, room ? 'fixed' : null);
  const family = familyTakenOffBy(read);
  if (family) return changed({ kind: 'drop', family });
  const fixedChange = fixed ? changeOf(fixed) : null;
  if (room) {
    const change: PictureEffectChange = { kind: 'lay', code: writePictureEffects(readPictureEffects(room.look)) };
    return changed(change, fixedChange && !asksAlike(change, fixedChange) ? 'room' : null);
  }
  if (fixedChange) return changed(fixedChange);
  const reading = readPictureEffectCode(read);
  if (reading.code !== '') {
    const { code, unread, repeated } = reading;
    return { kind: 'change', change: { kind: 'lay', code }, unread, repeated, sharedName: null };
  }
  return named.length > 0 ? { kind: 'lookless' } : { kind: 'unknown' };
}

function changed(change: PictureEffectChange, sharedName: 'room' | 'fixed' | null = null): PictureEffectAsk {
  return { kind: 'change', change, unread: [], repeated: [], sharedName };
}

function changeOf(fixed: PictureEffectFixedMeaning): PictureEffectChange {
  if (fixed.as === 'state') return { kind: 'lay', code: pictureEffectPresetCode(fixed.preset) };
  if (fixed.as === 'kind') return { kind: 'pick', effect: fixed.effect };
  return { kind: 'clear' };
}

function asksAlike(a: PictureEffectChange, b: PictureEffectChange): boolean {
  return a.kind === 'lay' && b.kind === 'lay' && a.code === b.code;
}

/** The family words of the form `動き:なし` take the effect of off; null for words of any other form. */
function familyTakenOffBy(read: string): PictureEffectFamily | null {
  const colon = read.indexOf(':');
  if (colon < 0) return null;
  const family = FAMILY_OF_WORD.get(keyOf(read.slice(0, colon)));
  return family && FIXED_OF_WORD.get(keyOf(read.slice(colon + 1)))?.as === 'none' ? family : null;
}

function keyOf(word: string): string {
  return word.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}
