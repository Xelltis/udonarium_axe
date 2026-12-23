import type { AdventurerRole } from '@axe/domain/rules5e/adventurer-features';
import type { ChoiceSheet, ClassPicks } from '@axe/domain/rules5e/class-choices';
import { allOf, type GearId, type Goods, type PackId, unpacked } from '@axe/domain/rules5e/gear-goods';
import { OWN_PAST } from '@axe/domain/rules5e/origins/pasts';
import { GAMES_TO_PLAY } from '@axe/domain/rules5e/proficiencies';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';

/** The choice of the older book between the packs it lays out for a calling. */
export const PACK = 'pack';
/** The choice of the newer book between what a past sets one out with and gold for it. */
export const PAST_GEAR = 'past-gear';
/**
 * The choice of the weapons somebody sets out with, and the lighter of the two sets a fighter of the newer book has.
 */
export const ARMS = 'first-arms';
export const LIGHTER = 'by-the-book-other';
/** The option of a choice of what somebody sets out with that has them have gold in place of it, by the newer book. */
export const FOR_GOLD = 'for-gold';

/**
 * The packs each book lays out for a calling. The older one has most choose between some, the first of which is what one
 * who has said nothing sets out with: one there is something to eat in.
 */
const PACKS: Readonly<Record<RulesEdition, Readonly<Record<AdventurerRole, readonly PackId[]>>>> = {
  '5.1': {
    barbarian: ['explorers-pack'],
    bard: ['entertainers-pack', 'diplomats-pack'],
    cleric: ['explorers-pack', 'priests-pack'],
    druid: ['explorers-pack'],
    fighter: ['dungeoneers-pack', 'explorers-pack'],
    monk: ['dungeoneers-pack', 'explorers-pack'],
    paladin: ['explorers-pack', 'priests-pack'],
    ranger: ['dungeoneers-pack', 'explorers-pack'],
    rogue: ['burglars-pack', 'dungeoneers-pack', 'explorers-pack'],
    sorcerer: ['dungeoneers-pack', 'explorers-pack'],
    warlock: ['dungeoneers-pack', 'scholars-pack'],
    wizard: ['explorers-pack', 'scholars-pack'],
  },
  '5.2.1': {
    barbarian: ['explorers-pack'],
    bard: ['entertainers-pack'],
    cleric: ['priests-pack'],
    druid: ['explorers-pack'],
    fighter: ['dungeoneers-pack'],
    monk: ['explorers-pack'],
    paladin: ['priests-pack'],
    ranger: ['explorers-pack'],
    rogue: ['burglars-pack'],
    sorcerer: ['dungeoneers-pack'],
    warlock: ['scholars-pack'],
    wizard: ['scholars-pack'],
  },
};

type Laid = Partial<Record<GearId, number>>;

/** What each book lays out for a calling beside its pack that is neither a weapon nor armour. */
const BESIDES: Readonly<Record<RulesEdition, Partial<Record<AdventurerRole, Laid>>>> = {
  '5.1': {
    cleric: { 'holy-amulet': 1 },
    druid: { 'mistletoe-focus': 1 },
    paladin: { 'holy-amulet': 1 },
    rogue: { 'thieves-tools': 1 },
    sorcerer: { 'component-pouch': 1 },
    warlock: { 'component-pouch': 1 },
    wizard: { 'component-pouch': 1, spellbook: 1 },
  },
  '5.2.1': {
    cleric: { 'holy-amulet': 1 },
    druid: { 'wooden-staff-focus': 1, 'herbalism-kit': 1 },
    paladin: { 'holy-amulet': 1 },
    ranger: { 'mistletoe-focus': 1, quiver: 1 },
    rogue: { 'thieves-tools': 1, quiver: 1 },
    sorcerer: { 'crystal-focus': 1 },
    warlock: { 'orb-focus': 1, book: 1 },
    wizard: { 'staff-focus': 1, robe: 1 },
  },
};

/** What an acolyte of the older book sets out with: the one past there is for one of somebody's own to be made of. */
const OF_ACOLYTES: Laid = {
  'holy-amulet': 1,
  book: 1,
  incense: 5,
  vestments: 1,
  'common-clothes': 1,
  pouch: 1,
};

/** What each past sets one out with that is neither a weapon nor coin. */
const OF_PASTS: Readonly<Record<RulesEdition, Readonly<Record<string, Laid>>>> = {
  '5.1': { acolyte: OF_ACOLYTES, [OWN_PAST]: OF_ACOLYTES },
  '5.2.1': {
    acolyte: { 'calligraphers-supplies': 1, book: 1, 'holy-amulet': 1, parchment: 10, robe: 1 },
    criminal: { 'thieves-tools': 1, crowbar: 1, pouch: 2, 'travelers-clothes': 1 },
    sage: { 'calligraphers-supplies': 1, book: 1, parchment: 8, robe: 1 },
    soldier: { 'healers-kit': 1, quiver: 1, 'travelers-clothes': 1 },
  },
};

/** The callings that set out with a tool they are at home with: an instrument, or by the newer book any of a trade. */
const WITH_A_TOOL: Readonly<Record<RulesEdition, readonly AdventurerRole[]>> = {
  '5.1': ['bard'],
  '5.2.1': ['bard', 'monk'],
};
const INSTRUMENTS: readonly GearId[] = [
  'lute',
  'flute',
  'lyre',
  'drum',
  'horn',
  'viol',
  'pan-flute',
  'shawm',
  'dulcimer',
  'bagpipes',
];
/** What is no tool of a trade among what somebody may be at home with: the kits, the games and the vehicles. */
const NO_TRADE: readonly string[] = [
  ...GAMES_TO_PLAY,
  'disguise-kit',
  'forgery-kit',
  'herbalism-kit',
  'navigators-tools',
  'poisoners-kit',
  'thieves-tools',
  'land-vehicles',
  'water-vehicles',
];
/** What a game goes by among what is sold, where that is not what one is at home with it by. */
const SOLD_AS: Readonly<Record<string, GearId>> = { 'three-dragon-ante-set': 'three-dragon-ante' };

/** The choice between the packs the older book lays out for a calling, nothing for one it lays out but one for. */
export function packChoiceOf(role: AdventurerRole): ChoiceSheet | undefined {
  const of = PACKS['5.1'][role];
  return of.length > 1 ? { id: PACK, from: 1, edition: '5.1', of } : undefined;
}

/** Who sets out, for {@link setsOutWith} to tell what with: by its calling, what it chose, and what it is at home with. */
export interface SettingOut {
  readonly role: AdventurerRole;
  readonly picks?: ClassPicks;
  readonly creature?: Pick<Creature, 'origin' | 'tools'>;
}

/**
 * What somebody sets out with of what the books sell that is neither a weapon nor armour: its pack with all that is in
 * it, what else its calling lays out for it, and what its past does; by the newer book nothing of what it has gold for.
 */
export function setsOutWith(edition: RulesEdition, { role, picks = {}, creature }: SettingOut): Goods {
  const packs = PACKS[edition][role];
  const pack = packs.find((one) => one === picks[PACK]) ?? packs[0];
  const known = Object.keys(creature?.tools ?? {});
  const past = creature?.origin?.past ?? '';
  const isNewer = edition === '5.2.1';
  const byCalling: Laid[] = [
    BESIDES[edition][role] ?? {},
    ...(WITH_A_TOOL[edition].includes(role) ? [{ [toolOf(role, known)]: 1 }] : []),
  ];
  const byPast: Laid[] = [
    Object.hasOwn(OF_PASTS[edition], past) ? OF_PASTS[edition][past] : {},
    ...(isNewer && past === 'soldier' ? [{ [gameOf(known)]: 1 }] : []),
  ];
  const hasPack = !(isNewer && picks[ARMS] === FOR_GOLD);
  const laid = [...(hasPack ? byCalling : []), ...(isNewer && picks[PAST_GEAR] === FOR_GOLD ? [] : byPast)];
  const each = laid.flatMap((goods) =>
    Object.entries(goods).map(([id, count]) => (count > 1 ? { [id]: count } : unpacked(id, edition)))
  );
  return allOf(hasPack ? unpacked(pack, edition) : undefined, ...each);
}

/** The gold each calling of the newer book sets out with beside its things, and in place of them. */
const GOLD_OF_CALLINGS: Readonly<Record<AdventurerRole, readonly [beside: number, instead: number]>> = {
  barbarian: [15, 75],
  bard: [19, 90],
  cleric: [7, 110],
  druid: [9, 50],
  fighter: [4, 155],
  monk: [11, 50],
  paladin: [9, 150],
  ranger: [7, 150],
  rogue: [8, 100],
  sorcerer: [28, 50],
  warlock: [15, 100],
  wizard: [5, 55],
};
/** The gold beside the lighter of the two sets of things the newer book has for a fighter. */
const GOLD_OF_THE_LIGHTER = 11;
/** The gold each past of the newer book has beside its things, and any of them in place of those. */
const GOLD_OF_PASTS: Readonly<Record<string, number>> = { acolyte: 8, criminal: 16, sage: 8, soldier: 14 };
const GOLD_FOR_A_PAST = 50;
/** The gold in the pouch of an acolyte of the older book, which tells of none for a calling. */
const GOLD_OF_ACOLYTES = 15;

/** How many pieces of gold somebody sets out with, by its calling, its past and what it chose of either. */
export function goldAtFirst(edition: RulesEdition, { role, picks = {}, creature }: SettingOut): number {
  const past = creature?.origin?.past;
  if (edition === '5.1') return past === undefined ? 0 : GOLD_OF_ACOLYTES;
  const [beside, instead] = GOLD_OF_CALLINGS[role];
  const arms = picks[ARMS];
  const byCalling = arms === FOR_GOLD ? instead : arms === LIGHTER ? GOLD_OF_THE_LIGHTER : beside;
  const byPast = picks[PAST_GEAR] === FOR_GOLD ? GOLD_FOR_A_PAST : (GOLD_OF_PASTS[past ?? ''] ?? 0);
  return byCalling + byPast;
}

/** What a character of somebody's own goes down with, of whom nobody knows what they set out with. */
export function setsOutAnyhow(edition: RulesEdition): Goods {
  return unpacked('explorers-pack', edition);
}

/** The instrument somebody is at home with, or the tool of a trade a monk is, and a lute for one at home with neither. */
function toolOf(role: AdventurerRole, known: readonly string[]): string {
  const instrument = INSTRUMENTS.find((one) => known.includes(one));
  if (role !== 'monk') return instrument ?? 'lute';
  return instrument ?? known.find((one) => !NO_TRADE.includes(one)) ?? 'lute';
}

function gameOf(known: readonly string[]): string {
  const game = known.find((one) => GAMES_TO_PLAY.includes(one)) ?? GAMES_TO_PLAY[0];
  return SOLD_AS[game] ?? game;
}
