import { type AskOption, decide } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { CREATURE_TYPES, type CreatureType } from '@axe/domain/rules5e/creature-types';
import { harder } from '@axe/domain/rules5e/gear-kit';
import { armsOfOwn, sheetIn } from '@axe/domain/rules5e/grips';
import { takesAs } from '@axe/domain/rules5e/harm';
import { magicItemOf, takeOutOfPouch } from '@axe/domain/rules5e/magic-items';
import type { AttackAction, RulesEdition, SaveAsked } from '@axe/domain/rules5e/rules-data';
import { averageOf, type Draw } from '@axe/domain/rules5e/rules-dice';
import { AMMO_KINDS, type AmmoKind, weaponNamed, weaponsWith } from '@axe/domain/rules5e/weapons';

/** What goes before the kind of ammunition that is silvered, in what it is counted by. */
const SILVERED = 'silvered/';
/** What goes before what ammunition coated with an oil is counted by that has it magic and sharp for a while. */
const COATED = 'coated/';
/** What the oil goes by, whose effect on somebody it is that some of its ammunition is coated with it. */
export const SHARPENING_OIL = 'oil-of-sharpness';
/** What a weapon and ammunition coated with it are the surer and the harder by. */
export const SHARPER = 3;
/** What the ammunition the books enchant goes by, the plain sort and the one that slays a kind of creature. */
export const MAGIC_AMMO = 'ammunition';
export const SLAYING_AMMO = 'ammunition-of-slaying';
/** What stands between the kind of ammunition and the kind of creature it slays. */
const AGAINST = '+';
/** How hard the save against what ammunition of slaying does besides is, and what that is. */
const SLAYING_DC = 17;
const SLAYING_DICE = '6d10';

/** Something somebody has to shoot with a weapon: what it is counted by, of what kind, and how many of it there are. */
export interface Shot {
  readonly id: string;
  readonly kind: AmmoKind;
  readonly count: number;
}

/** What a piece of ammunition is: of what kind, how much the surer, of silver or no, and what it slays. */
export interface AmmoSheet {
  readonly kind: AmmoKind;
  readonly plus: number;
  readonly silvered: boolean;
  readonly slays?: CreatureType;
  /** Whether it is coated with an oil that has it so for a while. */
  readonly coated?: true;
}

/** What a piece of ammunition is, by what it is counted by, or null for anything else. */
export function ammoOf(id: string): AmmoSheet | null {
  if (id.startsWith(COATED)) {
    const own = ammoOf(id.slice(COATED.length));
    return own && { ...own, plus: SHARPER, coated: true };
  }
  const isSilvered = id.startsWith(SILVERED);
  const plain = isSilvered ? id.slice(SILVERED.length) : id;
  const own = AMMO_KINDS.find((kind) => kind === plain);
  if (own) return { kind: own, plus: 0, silvered: isSilvered };
  const item = magicItemOf(id);
  if (item?.base !== MAGIC_AMMO && item?.base !== SLAYING_AMMO) return null;
  const [said, against] = item.of.split(AGAINST);
  const kind = AMMO_KINDS.find((one) => one === said);
  const slays = CREATURE_TYPES.find((one) => one === against);
  if (!kind) return null;
  return { kind, plus: item.plus, silvered: false, ...(slays ? { slays } : {}) };
}

/**
 * The kind of ammunition a blow is shot with, for one who goes about with weapons of the tables; nothing for any other,
 * nor for a weapon that makes what it shoots (see `AttackAction.makesShots`).
 */
export function ammoFor(battle: Pick<Battle, 'edition'>, action: AttackAction): AmmoKind | undefined {
  return action.makesShots ? undefined : sheetIn(battle, action)?.shoots?.ammo;
}

/** Somebody with ammunition of their own, as far as how much they have of it goes. */
export type Shooter = Pick<Fighter, 'creature' | 'quiver' | 'effects'>;

/** Whether some of the ammunition of somebody is coated yet with an oil that has it magic for a while. */
function isCoated({ effects }: Shooter): boolean {
  return effects.some(({ name, boon }) => name === SHARPENING_OIL && boon?.arms === undefined);
}

/**
 * How many of one kind of its own ammunition somebody has left, plain, silvered or coated, by what that is counted by:
 * what was coated is as it was before once that is over.
 */
export function ownAmmoLeft(fighter: Shooter, id: string): number {
  const { ammo = {}, silvered = {} } = armsOfOwn(fighter)?.pack ?? {};
  const what = ammoOf(id);
  if (!what) return 0;
  const { quiver = {} } = fighter;
  if (what.coated) return isCoated(fighter) ? (quiver[id] ?? 0) : 0;
  const own = quiver[id] ?? (what.silvered ? silvered : ammo)[what.kind] ?? 0;
  return own + (isCoated(fighter) ? 0 : (quiver[`${COATED}${id}`] ?? 0));
}

/**
 * What is counted apart of the ammunition of somebody whose own is all counted anew: what is coated yet with an oil.
 */
export function coatedApart(fighter: Shooter): Fighter['quiver'] {
  const { quiver = {} } = fighter;
  const coated = Object.entries(quiver).filter(([id]) => id.startsWith(COATED));
  return isCoated(fighter) && coated.length > 0 ? Object.fromEntries(coated) : undefined;
}

/** All the ammunition of its own somebody has left, plain, silvered and coated, of every kind it has any of. */
export function ownAmmoIn(fighter: Shooter): Shot[] {
  const ways = AMMO_KINDS.flatMap((kind) => [kind, `${SILVERED}${kind}`].map((id) => ({ id, kind })));
  return ['', COATED]
    .flatMap((start) => ways.map(({ id, kind }) => ({ id: `${start}${id}`, kind })))
    .map((one) => ({ ...one, count: ownAmmoLeft(fighter, one.id) }))
    .filter(({ count }) => count > 0);
}

/**
 * Everything somebody has to shoot of a kind: its own, plain and silvered, and what is enchanted out of the pouch its
 * side shares.
 */
export function shotsOf(battle: Battle, fighter: Fighter, kind: AmmoKind): Shot[] {
  const own = ownAmmoIn(fighter).filter((one) => one.kind === kind);
  const shared = fighter.side === 'party' ? Object.entries(battle.pouch ?? {}) : [];
  const magic = shared.flatMap(([id, count]) => (ammoOf(id)?.kind === kind ? [{ id, kind, count }] : []));
  return [...own, ...magic].filter(({ count }) => count > 0);
}

/**
 * Whether somebody has nothing left to shoot a blow with, or to throw: one who goes about with weapons of the tables by
 * what is left of its ammunition, and by the older rules a creature of a book by how much of that one of its kind is
 * taken to carry. A weapon that is thrown is struck with from near all the same.
 */
export function isOutOfShot(battle: Battle, fighter: Fighter, action: AttackAction, isFar = true): boolean {
  const kind = ammoFor(battle, action);
  if (kind) return shotsOf(battle, fighter, kind).length < 1;
  if (!isFar || armsOfOwn(fighter)) return false;
  const most = carriedByMonster(battle, fighter, action);
  return most !== undefined && (fighter.quiver?.[action.name] ?? 0) >= most;
}

/** The dice of how many weapons to throw a monster is taken to carry by the older rules, and of how much ammunition. */
const THROWN_BY_MONSTERS = { dice: 2, sides: 4 };
const SHOT_BY_MONSTERS = { dice: 2, sides: 10 };

/**
 * How many times a monster may throw or shoot a weapon, by the older rules, by which it carries so much for that, the
 * same for the same creature however often that is asked; nothing for any other blow.
 */
function carriedByMonster(
  { edition }: Pick<Battle, 'edition'>,
  { id, creature }: Fighter,
  { name, weapon, plus }: AttackAction
): number | undefined {
  const sheet = edition === '5.1' && plus === undefined && weapon ? weaponNamed(edition, name) : undefined;
  if (!sheet?.shoots && !sheet?.thrown) return undefined;
  const { dice, sides } = sheet.shoots ? SHOT_BY_MONSTERS : THROWN_BY_MONSTERS;
  return Array.from({ length: dice }, (_, at) => (spreadOf(`${id}/${creature.id}/${name}/${at}`) % sides) + 1).reduce(
    (sum, one) => sum + one,
    0
  );
}

/** A number out of a text that is another for most other texts, and the same for the same. */
function spreadOf(text: string): number {
  let spread = 2166136261;
  for (const letter of text) spread = Math.imul(spread ^ (letter.codePointAt(0) ?? 0), 16777619) >>> 0;
  return spread;
}

/** A blow as it is shot with a piece of ammunition at somebody: the surer and the harder, of silver, or slaying. */
export function shotWith(battle: Battle, action: AttackAction, id: string, target?: Fighter): AttackAction {
  const what = ammoOf(id);
  if (!what) return action;
  const { plus, silvered, slays } = what;
  const own: AttackAction = silvered ? { ...action, metal: 'silvered' } : action;
  if (plus === 0 && !slays) return own;
  const more = plus > 0 ? { ...harder(own, plus), bonus: own.bonus + plus } : own;
  const isSlain = slays !== undefined && target?.creature.type === slays;
  return { ...more, magical: true, ...(isSlain ? { then: slainBy(battle) } : {}) };
}

/** What a piece of ammunition of slaying does besides to one of the kind it slays, once it has harmed it. */
function slainBy({ edition }: Pick<Battle, 'edition'>): SaveAsked {
  const type = edition === '5.1' ? 'piercing' : 'force';
  return { save: 'con', dc: SLAYING_DC, half: true, ifHarmed: true, fail: { damage: [{ dice: SLAYING_DICE, type }] } };
}

/**
 * Has somebody take a piece of ammunition for a blow it is about to shoot: the one it picks, where it has more than one
 * sort of it. The blow as it is shot with that, and what the piece is counted by, for it to be found again.
 */
export function takeShot(
  battle: Battle,
  fighter: Fighter,
  action: AttackAction,
  isFar: boolean,
  target?: Fighter
): { action: AttackAction; shot?: string } {
  const kind = ammoFor(battle, action);
  if (!kind) {
    const counted = isFar && !armsOfOwn(fighter) && carriedByMonster(battle, fighter, action) !== undefined;
    if (counted) use(fighter, action.name, (fighter.quiver?.[action.name] ?? 0) + 1);
    return { action };
  }
  const shots = shotsOf(battle, fighter, kind);
  if (shots.length < 1) return { action };
  const own = bestShot(battle, action, shots, target).id;
  const options = shots.map(({ id, count }): AskOption => ({ id, name: id, thing: 'ammo', left: count }));
  const about = { is: 'shoots' as const, who: fighter.id, name: action.name, ...(target ? { at: target.id } : {}) };
  const pick = shots.length < 2 ? own : decide(battle, fighter, about, options, () => own);
  const shot = shots.some(({ id }) => id === pick) ? pick : own;
  if (magicItemOf(shot)) takeOutOfPouch(battle, shot);
  else use(fighter, shot, ownAmmoLeft(fighter, shot) - 1);
  return { action: shotWith(battle, action, shot, target), shot };
}

/** Counts something of somebody's to shoot anew, what was coated among it that is so no longer. */
function use(fighter: Fighter, id: string, count: number): void {
  const { [`${COATED}${id}`]: coated = 0, ...others } = fighter.quiver ?? {};
  const isStill = coated > 0 && isCoated(fighter);
  fighter.quiver = { ...others, ...(isStill ? { [`${COATED}${id}`]: coated } : {}), [id]: count };
}

/** How many pieces of ammunition a vial of the oil that sharpens it does for, by each edition. */
const COATS: Readonly<Record<RulesEdition, number>> = { '5.1': 5, '5.2.1': 20 };

/** The own ammunition of somebody an oil may coat: what is not magic yet, and cuts or pierces. */
export function coatableAmmo({ edition }: Pick<Battle, 'edition'>, fighter: Shooter): Shot[] {
  const isSharp = (kind: AmmoKind): boolean =>
    weaponsWith(edition, ({ shoots, damage }) => shoots?.ammo === kind && damage?.[1] !== 'bludgeoning').length > 0;
  return ownAmmoIn(fighter)
    .filter(({ id, kind }) => ammoOf(id)?.plus === 0 && isSharp(kind))
    .map((one) => ({ ...one, count: Math.min(one.count, COATS[edition]) }));
}

/**
 * Coats some of the own ammunition of somebody with the oil that sharpens it: by the older rules it is so for as long as
 * the oil lasts, and by the newer it is enchanted for good, and in the pouch its side shares.
 */
export function coatAmmo(battle: Battle, fighter: Fighter, { id, kind, count }: Shot): void {
  use(fighter, id, ownAmmoLeft(fighter, id) - count);
  if (battle.edition === '5.1') {
    const coated = `${COATED}${id}`;
    fighter.quiver = { ...fighter.quiver, [coated]: (fighter.quiver?.[coated] ?? 0) + count };
    return;
  }
  const made = `${MAGIC_AMMO}-${SHARPER}/${kind}`;
  (battle.pouch ??= {})[made] = (battle.pouch[made] ?? 0) + count;
}

/** How many blows somebody has to last for anything better than plain ammunition to be spent on it. */
const WORTH_BLOWS = 3;

/**
 * The piece somebody shoots left to itself: the plainest that harms its target as much as any does, but that what is
 * enchanted goes to one who will take several blows yet, or to one of the kind it slays.
 */
function bestShot(battle: Battle, action: AttackAction, shots: readonly Shot[], target?: Fighter): Shot {
  if (!target) return shots[0];
  const [first] = action.hit?.damage ?? [];
  const type = Array.isArray(first?.type) ? first.type[0] : first?.type;
  const harm = averageOf(first?.dice ?? '0');
  const shareOf = ({ magical, metal }: AttackAction): number =>
    type && type !== 'same'
      ? takesAs(target, type, magical === true, { battle, struck: { by: 'weapon', ...(metal ? { metal } : {}) } })
      : 1;
  const plain = shareOf(action);
  const worthOf = ({ id }: Shot): number => {
    const blow = shotWith(battle, action, id, target);
    const share = shareOf(blow);
    const more = blow.bonus - action.bonus + (blow.then?.ifHarmed ? averageOf(SLAYING_DICE) : 0);
    const isWorthIt = share > plain || target.hp > harm * (blow.then?.ifHarmed ? 1 : WORTH_BLOWS);
    return share * harm + (isWorthIt ? more : -more);
  };
  return shots.reduce((best, one) => (worthOf(one) > worthOf(best) ? one : best), shots[0]);
}

/**
 * Leaves a piece of ammunition lying that somebody shot, for half of those to be found again: one enchanted that hit is
 * no more than a plain one then.
 */
export function strew(fighter: Fighter, shot: string | undefined, isHit: boolean): void {
  const what = shot === undefined ? null : ammoOf(shot);
  if (!shot || !what) return;
  const id = isHit && magicItemOf(shot) ? what.kind : shot;
  fighter.strewn = { ...fighter.strewn, [id]: (fighter.strewn?.[id] ?? 0) + 1 };
}

/**
 * Has a piece somebody just shot somebody with be eaten away by what that one is made of (see `CreatureTrait.corrodes`),
 * for nobody to find it again: any with no magic in it, there being metal in every kind. By the newer rules it is that
 * once it has `dealt` any damage.
 */
export function eatAway(fighter: Fighter, shot: string | undefined, { creature }: Fighter, dealt: boolean): void {
  if (shot === undefined || magicItemOf(shot) || ammoOf(shot)?.coated) return;
  if (!creature.traits?.some(({ corrodes }) => corrodes && (dealt || !corrodes.dealing))) return;
  const left = (fighter.strewn?.[shot] ?? 0) - 1;
  if (left < 0) return;
  const { [shot]: _, ...rest } = fighter.strewn ?? {};
  fighter.strewn = left > 0 ? { ...rest, [shot]: left } : Object.keys(rest).length > 0 ? rest : undefined;
}

/** The seconds it takes to search where a fight was for what was shot in it. */
export const GATHER_S = 60;

/** How many pieces somebody would find again of what it shot in the last fight: half of them. */
export function strewnBy({ strewn = {} }: Fighter): number {
  return Math.floor(Object.values(strewn).reduce((sum, count) => sum + count, 0) / 2);
}

/**
 * Has somebody search for what it shot in the last fight: it has half of it again, the best of it first, and the rest
 * is lost. Nothing comes of it where it shot too little for that.
 */
export function gatherUp(battle: Battle, fighter: Fighter): Beat[] {
  let left = strewnBy(fighter);
  if (left < 1) return [];
  const found: Record<string, number> = {};
  const worthOf = (id: string): number =>
    magicItemOf(id) ? 3 : id.startsWith(COATED) ? 2 : id === ammoOf(id)?.kind ? 0 : 1;
  const lying = Object.entries(fighter.strewn ?? {}).sort(([a], [b]) => worthOf(b) - worthOf(a));
  for (const [id, count] of lying) {
    const some = Math.min(left, count);
    if (some < 1) continue;
    left -= some;
    found[id] = some;
    if (magicItemOf(id)) (battle.pouch ??= {})[id] = (battle.pouch[id] ?? 0) + some;
    else if (!id.startsWith(COATED)) use(fighter, id, ownAmmoLeft(fighter, id) + some);
    else fighter.quiver = { ...fighter.quiver, [id]: (fighter.quiver?.[id] ?? 0) + some };
  }
  fighter.strewn = undefined;
  return [{ is: 'gathers', who: fighter.id, found }];
}

/** Has nobody of some find any more of what they shot, as another fight begins. */
export function leaveStrewn(fighters: readonly Fighter[]): void {
  for (const fighter of fighters) fighter.strewn = undefined;
}

/** What ammunition of slaying slays, by the hundredths of the table it is drawn from. */
const SLAIN: readonly (readonly [upTo: number, kind: CreatureType])[] = [
  [10, 'aberration'],
  [15, 'beast'],
  [20, 'celestial'],
  [25, 'construct'],
  [35, 'dragon'],
  [45, 'elemental'],
  [50, 'humanoid'],
  [60, 'fey'],
  [70, 'fiend'],
  [75, 'giant'],
  [80, 'monstrosity'],
  [85, 'ooze'],
  [90, 'plant'],
  [100, 'undead'],
];

/** Ammunition of slaying as it is found, the kind of creature it slays drawn; anything else as it is. */
export function slayingDrawn(id: string, draw: Draw): string {
  if (!id.startsWith(`${SLAYING_AMMO}/`) || id.includes(AGAINST)) return id;
  const drawn = Math.floor(draw() * 100) + 1;
  const [, kind] = SLAIN.find(([upTo]) => drawn <= upTo) ?? SLAIN[SLAIN.length - 1];
  return `${id}${AGAINST}${kind}`;
}
