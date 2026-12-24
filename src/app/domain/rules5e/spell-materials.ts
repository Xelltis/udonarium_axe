import type { Goods } from '@axe/domain/rules5e/gear-goods';
import type { Creature, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';

/**
 * The materials of spells that have a price told of them, by each book: what they are of, what they have to be worth,
 * and whether the casting uses them up. A focus or a pouch of components stands in for none of them, so that whoever
 * casts such a spell has to have them.
 */

/** What is worth as much as there is of it, so that it is bought and counted by the piece of gold. */
export const LOOSE_STUFFS = [
  'gold-dust',
  'silver-dust',
  'ruby-dust',
  'jade-dust',
  'diamond-dust',
  'gem-dust',
  'pearl-dust',
  'fine-incense',
  'rare-oils',
  'gem-inks',
  'eye-salve',
] as const;
/** What is worth something as it is, one piece of it as much as it was bought for. */
export const WHOLE_STUFFS = [
  'diamond',
  'jewel',
  'agate',
  'jacinth',
  'sapphire',
  'pearl',
  'black-onyx',
  'silver-bar',
  'silver-rod',
  'tuned-rod',
  'platinum-ring',
  'ivory-strip',
  'jade-circlet',
  'tiny-sword',
  'tiny-door',
  'diviners-tokens',
  'seeing-focus',
  'scrying-focus',
  'ornate-vessel',
  'body-vessel',
  'gem-bowl',
  'relic-case',
  'own-likeness',
  'others-likeness',
  'binding-token',
  'dragon-token',
  'fine-chest',
  'tiny-chest',
] as const;
export type LooseStuff = (typeof LOOSE_STUFFS)[number];
export type WholeStuff = (typeof WHOLE_STUFFS)[number];
/** What among the goods of the books is asked for by itself, one of any of them. */
type Sold = 'holy-water' | 'ink' | 'holy-symbol';
/** The coins themselves, which a spell may use up. */
const COINS = 'coins';
export type Stuff = LooseStuff | WholeStuff | Sold | typeof COINS;

/** Some material a spell takes: what it is of, and what it has to be worth, in pieces of gold. */
export interface MaterialNeeded {
  readonly stuff: Stuff;
  readonly gp: number;
  /** How many of it, each of them worth that, where it is more than one. */
  readonly count?: number;
  /** Whether the casting uses it up. */
  readonly used?: true;
  /** Whether several of it may be worth that together, as with diamonds in the plural. */
  readonly together?: true;
  /** What of the casting has it take one for each: the corpses it is cast on, or the hit dice of its target. */
  readonly each?: 'corpse' | 'hitDie';
}

type Needs = readonly MaterialNeeded[];

const used = (stuff: Stuff, gp: number, more: Partial<MaterialNeeded> = {}): MaterialNeeded => ({
  stuff,
  gp,
  used: true,
  ...more,
});
const kept = (stuff: Stuff, gp: number, more: Partial<MaterialNeeded> = {}): MaterialNeeded => ({ stuff, gp, ...more });

/** What both books have a spell take. */
const BOTH: Readonly<Record<string, Needs>> = {
  'arcane-lock': [used('gold-dust', 25)],
  'arcane-sword': [kept('tiny-sword', 250)],
  'astral-projection': [used('jacinth', 1000), used('silver-bar', 100)],
  augury: [kept('diviners-tokens', 25)],
  awaken: [used('agate', 1000)],
  'circle-of-death': [kept('pearl-dust', 500)],
  clairvoyance: [kept('seeing-focus', 100)],
  clone: [used('diamond', 1000), kept('body-vessel', 2000)],
  contingency: [kept('own-likeness', 1500)],
  'continual-flame': [used('ruby-dust', 50)],
  'create-undead': [kept('black-onyx', 150, { each: 'corpse' })],
  divination: [used('fine-incense', 25)],
  'find-familiar': [used('fine-incense', 10)],
  'find-the-path': [kept('diviners-tokens', 100)],
  forbiddance: [kept('ruby-dust', 1000)],
  gate: [kept('diamond', 5000)],
  'glyph-of-warding': [used('diamond-dust', 200)],
  'greater-restoration': [used('diamond-dust', 100)],
  'guards-and-wards': [kept('silver-rod', 10)],
  hallow: [used('fine-incense', 1000)],
  'heroes-feast': [used('gem-bowl', 1000)],
  'holy-aura': [kept('relic-case', 1000)],
  identify: [kept('pearl', 100)],
  'illusory-script': [used('ink', 10)],
  'instant-summons': [used('sapphire', 1000)],
  'legend-lore': [used('fine-incense', 250), kept('ivory-strip', 50, { count: 4 })],
  'magic-circle': [used('silver-dust', 100)],
  'magic-jar': [used('ornate-vessel', 500)],
  'magic-mouth': [used('jade-dust', 10)],
  'magnificent-mansion': [kept('tiny-door', 15)],
  nondetection: [used('diamond-dust', 25)],
  'planar-binding': [used('jewel', 1000)],
  'plane-shift': [kept('tuned-rod', 250)],
  'programmed-illusion': [kept('jade-dust', 25)],
  'project-image': [kept('own-likeness', 5)],
  'raise-dead': [used('diamond', 500)],
  reincarnate: [used('rare-oils', 1000)],
  resurrection: [used('diamond', 1000)],
  revivify: [used('diamond', 300)],
  scrying: [kept('scrying-focus', 1000)],
  'secret-chest': [kept('fine-chest', 5000), kept('tiny-chest', 50)],
  sequester: [used('gem-dust', 5000)],
  shapechange: [kept('jade-circlet', 1500)],
  simulacrum: [used('ruby-dust', 1500)],
  stoneskin: [used('diamond-dust', 100)],
  symbol: [used('diamond-dust', 1000)],
  'teleportation-circle': [used('gem-inks', 50)],
  'true-resurrection': [used('diamond', 25_000, { together: true })],
  'true-seeing': [used('eye-salve', 25)],
  'warding-bond': [kept('platinum-ring', 50, { count: 2 })],
};

/** What each book has a spell take that the other does not, or otherwise. */
const APART: Readonly<Record<RulesEdition, Readonly<Record<string, Needs>>>> = {
  '5.1': {
    forcecage: [kept('ruby-dust', 1500)],
    imprisonment: [kept('binding-token', 500, { each: 'hitDie' })],
    revivify: [used('diamond', 300, { together: true })],
  },
  '5.2.1': {
    bless: [kept('holy-symbol', 5)],
    'chromatic-orb': [kept('diamond', 50)],
    forcecage: [used('ruby-dust', 1500)],
    'gentle-repose': [used(COINS, 0.02)],
    imprisonment: [kept('others-likeness', 5000)],
    'protection-from-evil-and-good': [used('holy-water', 25)],
    'summon-dragon': [kept('dragon-token', 500)],
  },
};

/** What a spell of a book takes that has a price told of it, as that book has it. */
export function materialsOf(edition: RulesEdition, id: string): Needs {
  const own = APART[edition];
  if (Object.hasOwn(own, id)) return own[id];
  return Object.hasOwn(BOTH, id) ? BOTH[id] : [];
}

/** The spells of a book that take something with a price told of it, by their ids. */
export function spellsWithMaterials(edition: RulesEdition): string[] {
  return [...new Set([...Object.keys(BOTH), ...Object.keys(APART[edition])])];
}

/** What stands before what a material is of, in what it goes by among the goods of a party. */
const MATERIAL = 'material/';

/** Whether a material is counted by the piece of gold it is worth. */
export function isLooseStuff(stuff: string): stuff is LooseStuff {
  return (LOOSE_STUFFS as readonly string[]).includes(stuff);
}
/** Whether a material is one thing worth something as it is. */
export const isWholeStuff = (stuff: string): stuff is WholeStuff => (WHOLE_STUFFS as readonly string[]).includes(stuff);

/**
 * What a material goes by among the goods of a party: `material/diamond/300` for a piece worth so much, and
 * `material/ruby-dust` for what is counted by the piece of gold it is worth.
 */
export function materialId(stuff: LooseStuff | WholeStuff, gp: number): string {
  return isLooseStuff(stuff) ? `${MATERIAL}${stuff}` : `${MATERIAL}${stuff}/${gp}`;
}

/** What a material is by what it goes by: what it is of, and what one of it is worth, in pieces of gold. */
export interface MaterialHad {
  readonly stuff: LooseStuff | WholeStuff;
  readonly gp: number;
}

/** Reads what {@link materialId} wrote, nothing for anything else. */
export function materialBehind(id: string): MaterialHad | undefined {
  if (!id.startsWith(MATERIAL)) return undefined;
  const [stuff, worth, ...more] = id.slice(MATERIAL.length).split('/');
  if (more.length > 0) return undefined;
  if (worth === undefined) return isLooseStuff(stuff) ? { stuff, gp: 1 } : undefined;
  const gp = Number(worth);
  return isWholeStuff(stuff) && Number.isInteger(gp) && gp > 0 ? { stuff, gp } : undefined;
}

/** The holy symbols among the goods of the books. */
const HOLY_SYMBOLS: readonly string[] = ['holy-amulet', 'holy-emblem', 'holy-reliquary'];

/** What would be taken out of the goods of a party for a material, or nothing where they have not enough of it. */
export function setAside(goods: Goods, need: MaterialNeeded, times = 1): Goods | undefined {
  const { stuff, gp, count = 1, together } = need;
  const many = count * times;
  const had = (id: string): number => (Object.hasOwn(goods, id) ? goods[id] : 0);
  if (stuff === COINS) return {};
  if (stuff === 'holy-symbol') {
    const id = HOLY_SYMBOLS.find((one) => had(one) > 0);
    return id === undefined ? undefined : { [id]: 1 };
  }
  if (!isLooseStuff(stuff) && !isWholeStuff(stuff)) return had(stuff) >= many ? { [stuff]: many } : undefined;
  if (isLooseStuff(stuff)) {
    const id = materialId(stuff, gp);
    return had(id) >= gp * many ? { [id]: gp * many } : undefined;
  }
  const pieces = Object.keys(goods)
    .flatMap((id) => {
      const piece = materialBehind(id);
      return piece?.stuff === stuff ? Array.from({ length: had(id) }, () => ({ id, gp: piece.gp })) : [];
    })
    .sort((a, b) => a.gp - b.gp);
  const fit = pieces.filter((one) => one.gp >= gp).slice(0, many);
  const taken = fit.length === many ? fit : together ? heaped(pieces, gp) : undefined;
  if (!taken) return undefined;
  const out: Record<string, number> = {};
  for (const { id } of taken) out[id] = (out[id] ?? 0) + 1;
  return out;
}

/** As few pieces as come to a worth together, the dearest first, or nothing where all of them do not. */
function heaped<T extends { readonly gp: number }>(pieces: readonly T[], gp: number): T[] | undefined {
  const taken: T[] = [];
  let sum = 0;
  for (const piece of [...pieces].reverse()) {
    if (sum >= gp) break;
    taken.push(piece);
    sum += piece.gp;
  }
  return sum >= gp ? taken : undefined;
}

/** What a casting of a spell takes that has a price told of it: that of its own, or what it was told to take. */
export function needsOf(
  edition: RulesEdition,
  { id, material, priced }: Pick<Spell, 'id' | 'material' | 'priced'>
): Needs {
  return priced ?? (material === 'costly' ? materialsOf(edition, id) : []);
}

/** The spells of some people that take each material, by what that goes by among the goods of a party. */
export function materialsWanted(
  edition: RulesEdition,
  people: readonly Creature[],
  spellOf: (id: string) => Spell | undefined
): ReadonlyMap<string, readonly string[]> {
  const known = people.flatMap(({ actions = [] }) =>
    actions.flatMap((one) => (one.kind === 'spells' ? one.spells : []))
  );
  const wanted = new Map<string, string[]>();
  for (const id of new Set(known.map(({ spell }) => spell))) {
    const spell = spellOf(id);
    for (const { stuff, gp } of spell ? needsOf(edition, spell) : []) {
      if (stuff === COINS || stuff === 'holy-symbol') continue;
      const at = isLooseStuff(stuff) || isWholeStuff(stuff) ? materialId(stuff, gp) : stuff;
      wanted.set(at, [...(wanted.get(at) ?? []), id]);
    }
  }
  return wanted;
}
