import type { Battle, Beat, EffectOn, Fighter, StandingShell, StandingSpell } from '@axe/domain/rules5e/battle';
import { markAnew } from '@axe/domain/rules5e/battle';
import { spaceOf } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { unveil } from '@axe/domain/rules5e/changing';
import {
  bringBack,
  GONE,
  layAsideStilled,
  letGo,
  LOSES_TURN,
  traitOf,
  wakeStilled,
} from '@axe/domain/rules5e/conditions';
import { growUp } from '@axe/domain/rules5e/growing';
import { bring } from '@axe/domain/rules5e/harm';
import { magicItemOf } from '@axe/domain/rules5e/magic-items';
import { MAGIC_JAR } from '@axe/domain/rules5e/magic-jar';
import type { AttackAction, DamageRoll, HitEffect } from '@axe/domain/rules5e/rules-data';
import { diceOf, diceText } from '@axe/domain/rules5e/rules-dice';
import { takeOnAgain } from '@axe/domain/rules5e/shapes';
import { takeSide } from '@axe/domain/rules5e/swaying';
import { openCells, stillerAt } from '@axe/domain/rules5e/wards';
import { BY_POWER, heldAs } from '@axe/domain/rules5e/weapons';

/**
 * Whether something on somebody is magic that goes on: what a spell or another piece of magic laid on it, but not what
 * that did once and is over, as having been knocked down, nor having no soul in it, or that of another.
 */
export function isMagicOn(battle: Battle, one: EffectOn): boolean {
  if (one.name === GONE || one.name === LOSES_TURN || one.name === MAGIC_JAR || one.binds) return false;
  if (one.condition === 'prone' || one.condition === 'exhaustion') return false;
  const spell = battle.spellOf(one.name);
  return spell ? !spell.mundane && !spell.stills : one.magic === true || magicItemOf(one.name) !== null;
}

/**
 * Has a creature go without the magic of what it wears and wields where all magic is stilled (see `Fighter.stilled`),
 * or have it again.
 */
export function wearsPlainly(fighter: Fighter): void {
  const whose = fighter.unshaped ? 'unshaped' : 'creature';
  const worn = fighter[whose];
  if (!worn) return;
  const plain = worn.unenchanted;
  if (fighter.stilled && plain) fighter[whose] = { ...plain, enchanted: worn };
  if (!fighter.stilled && worn.enchanted) fighter[whose] = worn.enchanted;
}

/**
 * Stills the magic of whoever has come where all magic is stilled (see `Spell.stills`), or that has come over them, and
 * wakes that of whoever is out of it. What magic laid on one is laid aside there, its time going by; what it wears and
 * wields is plain; one a spell called up winks out, and is back where it was once nothing stills magic there; and one
 * that moves by magic alone lies helpless. The walls magic holds up open where they are in it.
 */
export function settleStilled(battle: Battle): Beat[] {
  const stills = battle.standing.some(({ spell }) => battle.spellOf(spell)?.stills);
  const beats: Beat[] = [];
  if (stills || battle.fighters.some(({ stilled }) => stilled)) {
    for (const fighter of battle.fighters) if (!fighter.dead) beats.push(...settleOne(battle, fighter));
  }
  settleWalls(battle);
  return beats;
}

function settleOne(battle: Battle, fighter: Fighter): Beat[] {
  if (fighter.gone && !fighter.stilled) return [];
  const by = stillerAt(battle, fighter);
  if (!by) return fighter.stilled ? wake(battle, fighter) : [];
  const isNew = !fighter.stilled;
  fighter.stilled = true;
  const beats: Beat[] = isNew && !fighter.called ? [{ is: 'still', who: fighter.id, on: true }] : [];
  beats.push(...layAsideStilled(fighter, (one) => isMagicOn(battle, one)), ...takeSide(battle, fighter));
  if (isNew) wearsPlainly(fighter);
  if (isNew) beats.push(...unveil(battle, fighter));
  if (isNew && fighter.called) beats.push(...winkOut(battle, fighter, by));
  if (isNew && traitOf(fighter, 'undoneByDispel')) {
    const from = { name: by.spell, by: by.from };
    beats.push(...bring(battle, fighter, { is: 'incapacitated', until: 'leaves' }, from));
  }
  return beats;
}

/** Has one a spell called up be out of the world while magic is stilled where it is. */
function winkOut(battle: Battle, fighter: Fighter, { from }: StandingSpell): Beat[] {
  fighter.gone = true;
  fighter.effects.push({ name: GONE, from, stilled: true });
  return [{ is: 'gone', who: fighter.id }, ...letGo(battle, fighter)];
}

/** Has the magic about one that nothing stills any more work again. */
function wake(battle: Battle, fighter: Fighter): Beat[] {
  fighter.stilled = undefined;
  wearsPlainly(fighter);
  if (fighter.called) {
    fighter.effects = fighter.effects.filter((one) => !(one.name === GONE && one.stilled));
    return [...bringBack(battle, fighter), ...wakeStilled(fighter)];
  }
  const beats: Beat[] = [{ is: 'still', who: fighter.id, on: false }, ...unveil(battle, fighter)];
  const shaped = (fighter.suspended ?? []).find((one) => one.stilled && one.shape);
  beats.push(...wakeStilled(fighter), ...takeSide(battle, fighter));
  if (shaped && fighter.effects.includes(shaped)) beats.push(...takeOnAgain(battle, fighter, shaped));
  return [...beats, ...growUp(battle, fighter)];
}

/**
 * Opens the walls and the shells of force left where something keeps their magic out, and has them stand again where
 * nothing does any more.
 */
function settleWalls(battle: Battle): void {
  for (const standing of battle.standing) {
    const { wall, shell } = standing;
    if (shell) settleShell(battle, standing, shell);
    if (!wall) continue;
    const open = new Set(openCells(battle, standing, wall.cells));
    const stilled = wall.cells.filter((cell) => !open.has(cell));
    if (stilled.join() === (wall.stilled ?? []).join()) continue;
    const was = { ...standing, wall: { ...wall } };
    wall.stilled = stilled.length > 0 ? stilled : undefined;
    markAnew(battle, [was]);
  }
}

function settleShell(battle: Battle, standing: StandingSpell, shell: StandingShell): void {
  const cells = spaceOf(battle.ground.grid, shell);
  const open = new Set(openCells(battle, standing, cells));
  const stilled = cells.filter((cell) => !open.has(cell));
  if (stilled.join() === (shell.stilled ?? []).join()) return;
  shell.stilled = stilled.length > 0 ? stilled : undefined;
  markAnew(battle, [standing]);
}

/**
 * Whether a use is of magic, for where all magic is stilled: a spell cast, or what one cast before or a calling does as
 * though one were; what a magic item does; and what takes the Magic action.
 */
export function worksByMagic({ action, cast }: Use): boolean {
  if (cast) return !cast.spell.mundane;
  return magicItemOf(action.name) !== null || action.magic === true;
}

/**
 * A blow as it is struck at somebody where all magic is stilled, by one who is not: with nothing of the magic of what
 * it is struck with.
 */
export function plainBlow({ creature: { actions = [], ...creature } }: Fighter, action: AttackAction): AttackAction {
  const isPower = action.name.startsWith(BY_POWER);
  const named =
    (name: string) =>
    (one: { kind: string; name: string }): one is AttackAction =>
      one.kind === 'attack' && one.name === name;
  const plain = creature.unenchanted?.actions?.find(named(isPower ? heldAs(action.name) : action.name));
  const own = actions.find(named(action.name));
  if (!plain || !own) return { ...action, magical: undefined };
  const { hit, then, onTwenty, asks, through, surerOn, to, range, mostAtThings, harmless } = plain;
  const bonus = action.bonus + plain.bonus - own.bonus;
  const of = { then, onTwenty, asks, through, surerOn, to, range, mostAtThings, harmless };
  const isAsIs = action.hit === own.hit;
  return { ...action, ...of, bonus, hit: isAsIs ? hit : plainHit(action.hit, own.hit, hit), magical: undefined };
}

/**
 * What a blow does as it hits that is struck otherwise than its weapon has it, by another mastery or without what the
 * ability adds: with nothing of what the magic of the weapon adds to that.
 */
function plainHit(struck: HitEffect = {}, own: HitEffect = {}, plain: HitEffect = {}): HitEffect {
  const plus = ({ dice }: DamageRoll): number => diceOf(dice)?.plus ?? 0;
  const damage = struck.damage?.flatMap((roll, nth): DamageRoll[] => {
    const [had, has] = [own.damage?.[nth], plain.damage?.[nth]];
    if (!had) return [roll];
    if (!has) return [];
    const dice = diceOf(roll.dice);
    return [{ ...has, dice: dice ? diceText({ ...dice, plus: dice.plus + plus(has) - plus(had) }) : roll.dice }];
  });
  return { ...struck, damage };
}
