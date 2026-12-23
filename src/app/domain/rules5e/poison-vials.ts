import type { RulesEdition } from '@axe/domain/rules5e/rules-data';

/** How a poison gets at somebody: through the skin, swallowed, breathed in, or through a wound. */
export const POISON_WAYS = ['contact', 'ingested', 'inhaled', 'injury'] as const;
export type PoisonWay = (typeof POISON_WAYS)[number];

/** What a dose costs, in copper pieces, and weighs, in pounds. */
type Priced = readonly [cost: number, weight: number];

const GP = 100;

const alike = (cost: number): readonly [Priced, Priced] => [
  [cost * GP, 0],
  [cost * GP, 0],
];

/** What a dose of each poison costs by each book, the older first; nothing for the book that has it not. */
export const VIALS = {
  'basic-poison': alike(100),
  'assassins-blood': alike(150),
  'burnt-othur-fumes': alike(500),
  'crawler-mucus': alike(200),
  'drow-poison': [[200 * GP, 0], null],
  'essence-of-ether': alike(300),
  malice: alike(250),
  'midnight-tears': alike(1500),
  'oil-of-taggit': alike(400),
  'pale-tincture': alike(250),
  'purple-worm-poison': alike(2000),
  'serpent-venom': alike(200),
  'spiders-sting': [null, [200 * GP, 0]],
  torpor: alike(600),
  'truth-serum': alike(150),
  'wyvern-poison': alike(1200),
} as const satisfies Record<string, readonly [Priced | null, Priced | null]>;
export type VialId = keyof typeof VIALS;

/** The poison of the vials that wounds nobody by itself, but has whatever weapon it is on do so a while. */
export const BASIC_POISON = 'basic-poison';
export type PoisonId = Exclude<VialId, typeof BASIC_POISON>;

/** How each poison gets at somebody, the same in both books. */
const WAYS: Readonly<Record<PoisonId, PoisonWay>> = {
  'assassins-blood': 'ingested',
  'burnt-othur-fumes': 'inhaled',
  'crawler-mucus': 'contact',
  'drow-poison': 'injury',
  'essence-of-ether': 'inhaled',
  malice: 'inhaled',
  'midnight-tears': 'ingested',
  'oil-of-taggit': 'contact',
  'pale-tincture': 'ingested',
  'purple-worm-poison': 'injury',
  'serpent-venom': 'injury',
  'spiders-sting': 'injury',
  torpor: 'ingested',
  'truth-serum': 'ingested',
  'wyvern-poison': 'injury',
};

/** Whether something is a poison that is breathed in, by what it goes by. */
export function isInhaled(name: string): boolean {
  return Object.hasOwn(WAYS, name) && WAYS[name as PoisonId] === 'inhaled';
}

/** What a dose drawn from a creature that has no name of its own among the vials goes by, before that creature's id. */
const DRAWN = 'venom-of-';

/** What a dose drawn from a creature goes by: that of the vials that is its poison, or its own (see `poisonOf`). */
export function venomOf(monster: string): string {
  return DRAWN_AS[monster] ?? `${DRAWN}${monster}`;
}

/** The creature whose own poison a dose is, where no vial of the books is that. */
export function drawnFrom(id: string): string | undefined {
  return id.startsWith(DRAWN) ? id.slice(DRAWN.length) : undefined;
}

/** The poisons of the vials that are drawn from creatures of the books. */
const DRAWN_AS: Readonly<Record<string, PoisonId>> = {
  'giant-poisonous-snake': 'serpent-venom',
  'giant-venomous-snake': 'serpent-venom',
  'purple-worm': 'purple-worm-poison',
  wyvern: 'wyvern-poison',
};

function isPoison(id: string): id is PoisonId {
  return Object.hasOwn(WAYS, id);
}

/** How a dose of poison gets at somebody; nothing for what is no poison, or wounds nobody by itself. */
export function wayOfPoison(id: string): PoisonWay | undefined {
  if (isPoison(id)) return WAYS[id];
  return drawnFrom(id) === undefined ? undefined : 'injury';
}

/** Whether there is such a dose of poison by a book, whoever sells it. */
export function isVialOf(id: string, edition: RulesEdition): boolean {
  if (Object.hasOwn(VIALS, id)) return VIALS[id as VialId][edition === '5.1' ? 0 : 1] !== null;
  return drawnFrom(id) !== undefined;
}
