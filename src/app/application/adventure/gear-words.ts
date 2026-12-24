import type { TranslateFn } from '@axe/application/i18n/translate.token';
import { coinsTold } from '@axe/domain/adventure/trade';
import { ARMOUR_ASKS, type ArmourId, isArmourId } from '@axe/domain/rules5e/gear-armour';
import { ARMOURS } from '@axe/domain/rules5e/gear-armour';
import { type Good, goodOf, type Goods, isPack, unpacked } from '@axe/domain/rules5e/gear-goods';
import { DEVICE, type GearDeed } from '@axe/domain/rules5e/gear-names';
import { drawnFrom } from '@axe/domain/rules5e/poison-vials';
import { GAMES_TO_PLAY, isInstrument, isTool } from '@axe/domain/rules5e/proficiencies';
import type { DamageKind, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { isLooseStuff, materialBehind, type MaterialNeeded } from '@axe/domain/rules5e/spell-materials';
import { bardingOf } from '@axe/domain/rules5e/tack';
import type { AnimalSheet } from '@axe/domain/rules5e/wares';
import type { AmmoKind, Flight, WeaponSheet } from '@axe/domain/rules5e/weapons';

const GROUP = 'feature.dungeonRun.rules';

/** Names a creature by its id, for the poison that comes from it. */
type CreatureNamed = (id: string) => string;

/** What something of the gear is called. */
export function goodWords(t: TranslateFn, id: string, creature: CreatureNamed): string {
  const from = drawnFrom(id);
  if (from !== undefined) return t(`${GROUP}.good.venomOf`, { creature: creature(from) });
  if (id.startsWith(DEVICE)) return t(`${GROUP}.good.deviceThat`, { does: deviceWords(t, id) });
  const material = materialBehind(id);
  if (material) {
    return isLooseStuff(material.stuff) ? t(`${GROUP}.material.${material.stuff}`) : materialWords(t, material);
  }
  const armour = bardingOf(id);
  if (armour) return t(`${GROUP}.good.barding`, { armour: t(`${GROUP}.good.${armour}`) });
  return t(isTool(id) ? `${GROUP}.tool.${id}` : `${GROUP}.good.${id}`);
}

/** What a clockwork device does, by what it goes by among the goods. */
export function deviceWords(t: TranslateFn, id: string): string {
  return t(`${GROUP}.device.${id.slice(DEVICE.length)}`);
}

/** What a material with a price is called, with what one of it is worth, and how many of it where that is more. */
export function materialWords(
  t: TranslateFn,
  { stuff, gp, count = 1 }: Pick<MaterialNeeded, 'stuff' | 'gp' | 'count'>
): string {
  const what = t(`${GROUP}.material.${stuff}`);
  if (stuff === 'coins') return what;
  const one = t(`${GROUP}.materialWorth`, {
    what,
    gp: gp.toLocaleString('en-US'),
  });
  return count > 1 ? `${one}×${count}` : one;
}

/** What somebody does with something of the gear, as it is offered. */
export function gearDeedWords(t: TranslateFn, does: GearDeed, what: string): string {
  return t(`${GROUP}.withGear.${does}`, { what });
}

/** What is told of by each book in words of its own. */
const TOLD_APART: ReadonlySet<string> = new Set([
  'acid',
  'alchemists-fire',
  'antitoxin',
  'ball-bearings',
  'basic-poison',
  'bedroll',
  'bell',
  'blanket',
  'book',
  'caltrops',
  'chain',
  'chest',
  'climbers-kit',
  'costume',
  'game',
  'grappling-hook',
  'holy-water',
  'hunting-trap',
  'instrument',
  'iron-spikes',
  'ladder',
  'manacles',
  'oil',
  'paper',
  'parchment',
  'perfume',
  'pole',
  'pouch',
  'purple-worm-poison',
  'rope',
  'serpent-venom',
  'shovel',
  'signal-whistle',
  'tinderbox',
  'torpor',
  'wyvern-poison',
]);

/** What the texts of some goods go by, for those that share one. */
function toldAs(id: string): string {
  if (isInstrument(id)) return 'instrument';
  return id === 'three-dragon-ante' || GAMES_TO_PLAY.includes(id) ? 'game' : id;
}

/** What something of the gear is for by one of the books, in a line or two. */
export function goodDoesWords(t: TranslateFn, id: string, edition: RulesEdition, creature: CreatureNamed): string {
  const said = (key: string, params: Record<string, unknown> = {}) => t(`${GROUP}.goodDoes.${key}`, params);
  const from = drawnFrom(id);
  if (from !== undefined) return said('drawn', { creature: creature(from) });
  if (isPack(id))
    return said('packed', {
      goods: goodsWords(t, unpacked(id, edition), edition, creature),
    });
  if (isArmourId(id)) return armourWords(t, id);
  const armour = bardingOf(id);
  if (armour) return said('barding', { does: armourWords(t, armour) });
  if (id.startsWith(DEVICE)) return edition === '5.1' ? said(id) : said('deviceThat', { does: deviceWords(t, id) });
  const key = toldAs(id);
  return said(isTool(id) || TOLD_APART.has(key) ? `${key}.${edition === '5.1' ? 'older' : 'newer'}` : key);
}

/**
 * So many of each of some goods, one after another; what comes in uses counted by the whole of them where it can be.
 */
export function goodsWords(t: TranslateFn, goods: Goods, edition: RulesEdition, creature: CreatureNamed): string {
  return Object.entries(goods)
    .map(([id, count]) => countedWords(t, goodWords(t, id, creature), wholesOf(goodOf(id, edition), count)))
    .join(t(`${GROUP}.comma`));
}

/** So many of something, or its name alone for one. */
export function countedWords(t: TranslateFn, name: string, count: number): string {
  return count === 1 ? name : t(`${GROUP}.goodDoes.packedMany`, { name, count });
}

/** How many whole ones so many uses of something are; as many as there are for what is not used up so. */
function wholesOf(good: Good | undefined, count: number): number {
  return good?.uses === undefined ? count : Math.ceil(count / good.uses);
}

/** What some armour gives its wearer, and what it takes of it. */
function armourWords(t: TranslateFn, id: ArmourId): string {
  const said = (key: string, params: Record<string, unknown> = {}) => t(`${GROUP}.goodDoes.${key}`, params);
  if (id === 'shield') return said('shield');
  const { ac, most } = ARMOURS[id];
  const { strength, loud } = ARMOUR_ASKS[id] ?? {};
  const guards = most === 0 ? 'armour' : most === Infinity ? 'armourDex' : 'armourMost';
  return [
    said(guards, { ac, most }),
    strength === undefined ? '' : said('armourStrength', { score: strength }),
    loud ? said('armourLoud') : '',
  ]
    .filter((one) => one !== '')
    .join(t(`${GROUP}.comma`));
}

/** How far an animal that is sold goes in a turn, and how much it carries. */
export function animalWords(t: TranslateFn, { feet, carries }: AnimalSheet): string {
  return t(`${GROUP}.goodDoes.animal`, { feet, carries: carries.toLocaleString('en-US') });
}

/** So much money, by the copper piece, in the fewest coins of gold, silver and copper it comes to. */
export function priceWords(t: TranslateFn, copper: number): string {
  const told = coinsTold(copper);
  const said = (['gold', 'silver', 'copper'] as const).flatMap((kind) =>
    told[kind] > 0 ? [t(`${GROUP}.price.${kind}`, { count: told[kind].toLocaleString('en-US') })] : []
  );
  return said.length > 0 ? said.join(' ') : t(`${GROUP}.price.gold`, { count: 0 });
}

/** What a kind of damage and a kind of ammunition are called. */
interface WeaponSaid {
  readonly damage: (kind: DamageKind) => string;
  readonly ammo: (kind: AmmoKind) => string;
}

/** What a weapon does and how it is held, by its properties, and what it does for one who has mastered it. */
export function weaponWords(t: TranslateFn, sheet: WeaponSheet, { damage, ammo }: WeaponSaid): string {
  const said = (key: string, params: Record<string, unknown> = {}) => t(`${GROUP}.weaponDoes.${key}`, params);
  const { versatile, thrown, shoots, special, mastery, twoHanded } = sheet;
  const flight = ([near, far]: Flight) => ({ near, far });
  return [
    sheet.damage ? said('damage', { dice: sheet.damage[0], type: damage(sheet.damage[1]) }) : '',
    versatile ? said('versatile', { dice: versatile }) : '',
    special === 'net' ? said('net') : '',
    thrown ? said('thrown', flight(thrown)) : '',
    shoots ? said('shoots', { ...flight(shoots.range), ammo: ammo(shoots.ammo) }) : '',
    ...(['light', 'finesse', 'heavy', 'reach', 'loading'] as const).map((one) => (sheet[one] ? said(one) : '')),
    twoHanded ? said('twoHanded') : '',
    mastery ? said('mastery', { what: t(`feature.dungeonRun.hand.way.${mastery}`) }) : '',
  ]
    .filter((one) => one !== '')
    .join(t(`${GROUP}.comma`));
}
