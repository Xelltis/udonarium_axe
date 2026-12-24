import { decide } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf } from '@axe/domain/rules5e/battle';
import { bodyWeightOf, weightOfOwn } from '@axe/domain/rules5e/burdens';
import { dropEffects, scoreShiftOf } from '@axe/domain/rules5e/conditions';
import { byHarm, weaponsByHarm, weaponsHeldBy, weaponsOn } from '@axe/domain/rules5e/dropped-weapons';
import { isByPact } from '@axe/domain/rules5e/pact-arms';
import type {
  AttackAction,
  BoonGiven,
  CreatureAction,
  DamageKind,
  DamageRoll,
  Imbued,
  SmallAction,
  Spell,
} from '@axe/domain/rules5e/rules-data';
import { ABILITIES, cantripTierOf, modifierOf } from '@axe/domain/rules5e/rules-data';
import { averageOf, diceOf, diceText } from '@axe/domain/rules5e/rules-dice';
import { isStruckWith } from '@axe/domain/rules5e/weapons';
import { isPlainWeapon } from '@axe/domain/rules5e/wearing';

/** What the blows of a creature with nothing but its own body go by the name of, with whatever goes before that. */
const BARE = /\bUnarmed Strike$/;

/** The blow a fighter strikes by a name, as its action or its bonus action. */
function blowOf({ creature }: Fighter, name: string): AttackAction | undefined {
  return [...(creature.actions ?? []), ...(creature.bonus ?? [])].find(
    (one): one is AttackAction => one.kind === 'attack' && one.name === name
  );
}

/** The weapons a fighter holds that something it does may fill, the one it deals the most with first. */
export function imbuable(battle: Battle, fighter: Fighter, { imbues }: SmallAction): string[] {
  if (!imbues) return [];
  return weaponsByHarm(battle, fighter).filter((name) => {
    const blow = blowOf(fighter, name);
    return blow !== undefined && (!imbues.melee || blow.to !== 'ranged');
  });
}

/** What an action gives whoever does it, the weapon it fills being the one they pick where it may be one of several. */
export function giftOf(battle: Battle, fighter: Fighter, action: SmallAction): BoonGiven {
  const { imbues, gives = {} } = action;
  if (!imbues) return gives.flyLaden ? ladenBy(battle, fighter, gives, gives.flyLaden) : gives;
  const { melee: _, ...arms } = imbues;
  const names = imbuable(battle, fighter, action);
  const options = names.map((name) => ({ id: name, name, thing: 'weapon' as const }));
  const about = { is: 'wields' as const, who: fighter.id, name: action.name };
  const weapon = names.length < 2 ? names[0] : decide(battle, fighter, about, options, () => names[0]);
  return names.includes(weapon) ? { ...gives, arms: { weapon, ...arms } } : gives;
}

/** What bears somebody through the air gives them, the slower for one who is too heavy for it with all they carry. */
function ladenBy(
  { edition }: Battle,
  fighter: Fighter,
  { flyLaden: _, ...gives }: BoonGiven,
  { over, fly }: NonNullable<BoonGiven['flyLaden']>
): BoonGiven {
  return bodyWeightOf(fighter) + weightOfOwn(fighter, edition) > over ? { ...gives, fly } : gives;
}

/**
 * The weapons of a fighter's that a spell of its own, or of another's, may fill, the one it deals the most with first:
 * those it holds, or any it has about it where the spell touches a plain one; of the kinds the spell names, or the very
 * ones it names, or any; and none magic is in where it is to be a plain one, but for what the same caster has put into it by the same spell, which
 * ends as that is cast anew.
 */
export function filledBy(
  battle: Battle,
  fighter: Fighter,
  { id, imbues }: Pick<Spell, 'id' | 'imbues'>,
  by = fighter.id
): string[] {
  if (!imbues) return [];
  const { of: kinds, with: ones, mundane } = imbues;
  const has = mundane ? weaponsOn(battle, fighter) : weaponsHeldBy(battle, fighter);
  return byHarm(fighter, has).filter(
    (name) =>
      blowOf(fighter, name) !== undefined &&
      (!kinds || kinds.some((kind) => name.endsWith(kind))) &&
      (!ones || ones.includes(name)) &&
      (!mundane || !isEnchanted(fighter, name, (one) => one.name === id && one.from === by))
  );
}

/** Whether a weapon somebody holds is of magic: by itself, or by what fills it but for what is left out of account. */
function isEnchanted(fighter: Fighter, name: string, isSpared: (one: EffectOn) => boolean): boolean {
  const blow = blowOf(fighter, name);
  const filled = fighter.effects.filter(({ boon }) => boon?.arms?.magical && boon.arms.weapon === name);
  return (blow !== undefined && !isPlainWeapon(fighter.creature, blow)) || filled.some((one) => !isSpared(one));
}

/** What a spell that fills a weapon adds to hit and to harm with it out of a higher slot (see `Spell.slot`). */
export function sharperAt({ slot }: Pick<Spell, 'slot'>, level: number): Pick<Imbued, 'toHit' | 'toHarm'> {
  const plus = slot?.enchants?.filter(({ from }) => level >= from).at(-1)?.plus;
  return plus ? { toHit: plus, toHarm: plus } : {};
}

/** How a spell that fills a weapon is cast: by what ability, what that adds, and out of what level of slot. */
export type FilledAt = Pick<Imbued, 'by' | 'plus'> & { level: number };

/**
 * What a spell fills a weapon with that its caster holds, or whoever it touches, that being the one the caster picks
 * where it may be one of several (see `Spell.imbues`): or nothing, where that one holds none to fill.
 */
export function armsGiven(
  battle: Battle,
  caster: Fighter,
  holder: Fighter,
  spell: Spell,
  casting: FilledAt
): BoonGiven['arms'] {
  const names = filledBy(battle, holder, spell, caster.id);
  const options = names.map((name) => ({ id: name, name, thing: 'weapon' as const }));
  const about = { is: 'wields' as const, who: caster.id, name: spell.id };
  const weapon = names.length < 2 ? names[0] : decide(battle, caster, about, options, () => names[0]);
  return names.includes(weapon) ? fillingOf(caster, spell, weapon, casting) : undefined;
}

/**
 * What a spell fills one weapon with, by how far its caster has come, the level of slot it is cast from, and, for one
 * that has the weapon struck by it, the ability it casts by.
 */
export function fillingOf(
  { creature: { cr } }: Fighter,
  { imbues, slot }: Pick<Spell, 'imbues' | 'slot'>,
  weapon: string,
  { level, ...casting }: FilledAt
): BoonGiven['arms'] {
  if (!imbues) return undefined;
  const { of: _, with: __, mundane: ___, grows, casts, ...filled } = imbues;
  const dice = grows?.[Math.min(cantripTierOf(cr), grows.length - 1)];
  return {
    weapon,
    ...filled,
    ...(dice ? { dice } : {}),
    ...sharperAt({ slot }, level),
    ...(casts ? casting : {}),
  };
}

/** What fills what a fighter strikes a blow with: the weapon of the blow, or its own body. */
function armsOf(fighter: Fighter, action: AttackAction): Imbued[] {
  if (fighter.stilled) return [];
  const isBare = BARE.test(action.name);
  const pact = isBare ? [] : pactFilling(fighter, action);
  return [
    ...pact,
    ...boonsOf(fighter).flatMap(({ arms, unarmed }) => {
      const isIt = arms !== undefined && isStruckWith(fighter.creature, action, arms.weapon);
      const filled = isBare ? unarmed : isIt ? arms : undefined;
      return filled ? [filled] : [];
    }),
  ];
}

/** What the weapon of a pact lets whoever has it deal in place of what that deals itself, by the newer rules. */
const PACT_HARMS: readonly DamageKind[] = ['necrotic', 'psychic', 'radiant'];

/** What a pact makes of the weapon one has by it, by the newer rules: struck with by charisma, for harm of other kinds. */
function pactFilling({ creature }: Fighter, { name }: AttackAction): Imbued[] {
  if (creature.arms?.pact?.edition !== '5.2.1' || !isByPact(creature, name)) return [];
  return [{ by: 'cha', plus: modifierOf(creature.scores[ABILITIES.indexOf('cha')]), orAny: PACT_HARMS }];
}

/** The dice a blow deals with those of what fills its weapon in place of its own, where they are no worse, and more. */
function diceFilled(own: string, dice: string | undefined, more: number): string {
  const { count, sides, plus } = diceOf(own) ?? { count: 0, sides: 0, plus: 0 };
  const flat = count > 0 ? { count, sides, plus: 0 } : { count: 0, sides: 0, plus: 1 };
  const given = dice === undefined ? null : diceOf(dice);
  const best = given && averageOf(diceText(given)) >= averageOf(diceText(flat)) ? given : flat;
  return diceText({ ...best, plus: best.plus + plus - flat.plus + more });
}

/**
 * A blow as it is struck with a weapon that something fills, or unarmed with what a creature has grown: the surer to
 * hit, of magic, by another ability where that is better, with other dice, with what the weapon itself deals being of
 * another kind, or of one of two, whichever harms the more, and with more besides.
 */
export function asImbued(fighter: Fighter, action: AttackAction): AttackAction {
  return armsOf(fighter, action).reduce((blow, arms) => struckWith(fighter, blow, arms), action);
}

function struckWith(fighter: Fighter, action: AttackAction, arms: Imbued): AttackAction {
  const { toHit = 0, toHarm = 0, magical, or, orAny = [], type, dice, adds: besides = [], asks } = arms;
  const own = action.by ?? 'str';
  const adds = action.plus ?? modifierOf(fighter.creature.scores[ABILITIES.indexOf(own)]);
  const isBetter = arms.plus !== undefined && arms.plus > adds + scoreShiftOf(fighter, own);
  const more = isBetter ? arms.plus! - adds : 0;
  const [first] = action.hit?.damage ?? [];
  const filled = (roll: DamageRoll): DamageRoll => {
    if (roll.type === 'same' || roll.type !== first.type) return roll;
    const isItsOwn = roll === first || roll.instead === 'twoHands';
    const changed = isItsOwn ? { ...roll, dice: diceFilled(roll.dice, dice, more + toHarm) } : roll;
    if (type) return { ...changed, type };
    const others = [...(or ? [or] : []), ...orAny];
    return others.length < 1
      ? changed
      : { ...changed, type: [...(Array.isArray(roll.type) ? roll.type : [roll.type]), ...others] };
  };
  const damage = [...(action.hit?.damage ?? []).map(filled), ...besides];
  const hit = damage.length > 0 ? { ...action.hit, damage } : action.hit;
  return {
    ...action,
    bonus: action.bonus + toHit + more,
    ...(isBetter && arms.by ? { by: arms.by } : {}),
    ...(isBetter && action.plus !== undefined ? { plus: arms.plus } : {}),
    ...(magical ? { magical } : {}),
    ...(asks ? { asks: [...(action.asks ?? []), asks] } : {}),
    ...(hit ? { hit } : {}),
  };
}

/** Ends what fills a weapon of a fighter's as it leaves its hands, but for what stays in it (see `Imbued.stays`). */
export function emptyArms(fighter: Fighter, weapon: string): Beat[] {
  return dropEffects(fighter, ({ boon }) => boon?.arms?.weapon === weapon && !boon.arms.stays);
}

/** Ends what fills the weapon of a blow till that hits a creature (see `Imbued.once`), as it has hit one. */
export function emptyByHit(fighter: Fighter, action: AttackAction): Beat[] {
  const isGone = ({ boon }: EffectOn): boolean =>
    boon?.arms?.once === true && isStruckWith(fighter.creature, action, boon.arms.weapon);
  return dropEffects(fighter, isGone);
}

/** Whether what fills a weapon is of the grasp of whoever holds it, and ends as that puts the weapon away. */
export function isOfTheGrasp({ boon }: EffectOn, away: readonly string[]): boolean {
  const { arms } = boon ?? {};
  return arms !== undefined && (arms.by !== undefined || arms.whileHeld === true) && away.includes(arms.weapon);
}

/** Ends what fills a weapon somebody has just thrown, once all that came of the throw is done, but for one come back. */
export function emptyThrown(fighter: Fighter, { name, to, returns }: AttackAction, came: readonly Beat[]): Beat[] {
  const isThrown =
    to === 'either' && !returns && came.some((one) => one.is === 'attack' && one.who === fighter.id && one.far);
  return isThrown ? emptyArms(fighter, name) : [];
}

/** Whether a fighter is about to take the Attack action, or is in the midst of it with blows of it left. */
export function isAttacking({ spent, creature }: Fighter): boolean {
  const { pending = [] } = spent;
  if (pending.length < 1) return !spent.action;
  const names = (creature.actions ?? []).flatMap((one) =>
    one.kind === 'multi' && one.attackAction ? one.steps.flatMap(({ of }) => of) : []
  );
  return pending.some(({ of }) => of.some((name) => names.includes(name)));
}

/** Whether something is the Attack action, or an attack that is the whole of one. */
export function isAttackAction(action: CreatureAction): boolean {
  if (action.kind === 'multi') return action.attackAction === true;
  if (action.gear !== undefined) return action.replacesAttack === true;
  return action.kind === 'attack' || action.anybodys === true;
}
