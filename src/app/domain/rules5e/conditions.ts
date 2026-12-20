import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { dropStanding, fighterOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, GROUND, groundIs, hasLine, lineMeets } from '@axe/domain/rules5e/battle-ground';
import type { Ability, BoonGiven, ConditionName, CreatureTrait, TraitName } from '@axe/domain/rules5e/rules-data';
import { CELLS_OF_SIZE } from '@axe/domain/rules5e/rules-data';

/** Conditions that keep a creature from doing anything, each of them bringing incapacitation with it. */
const HELPLESS: readonly ConditionName[] = ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'];
const ROOTED: readonly ConditionName[] = ['grappled', 'restrained', 'paralyzed', 'petrified', 'unconscious'];
const EXPOSED: readonly ConditionName[] = ['blinded', 'paralyzed', 'petrified', 'restrained', 'stunned', 'unconscious'];
const LIMP: readonly ConditionName[] = ['paralyzed', 'petrified', 'stunned', 'unconscious'];

/** Whether a creature has a condition, whatever brought it. */
export function hasCondition(fighter: Fighter, condition: ConditionName): boolean {
  return fighter.effects.some(
    (one) => one.condition === condition || (one.boon?.conditions?.includes(condition) ?? false)
  );
}

function hasAnyOf(fighter: Fighter, conditions: readonly ConditionName[]): boolean {
  return conditions.some((condition) => hasCondition(fighter, condition));
}

/** Every condition a creature has, each once. */
export function conditionsOf(fighter: Fighter): ConditionName[] {
  const found = new Set<ConditionName>();
  for (const one of fighter.effects) {
    if (one.condition) found.add(one.condition);
    for (const condition of one.boon?.conditions ?? []) found.add(condition);
  }
  return [...found];
}

/** Whether a creature can act and react. */
export function canAct(fighter: Fighter): boolean {
  return isUp(fighter) && !fighter.idle && !hasAnyOf(fighter, HELPLESS);
}

/** Whether blows at a creature are struck with advantage for the state it is in. */
export function isExposed(fighter: Fighter): boolean {
  return hasAnyOf(fighter, EXPOSED);
}

/** Whether a creature fails every save of strength and dexterity, and a blow from beside it is a critical hit. */
export function isLimp(fighter: Fighter): boolean {
  return hasAnyOf(fighter, LIMP);
}

/** Whether a blow struck from beside a creature is a critical hit. */
export function isHelplessToBlows(fighter: Fighter): boolean {
  return hasCondition(fighter, 'paralyzed') || hasCondition(fighter, 'unconscious');
}

/** The boons a creature is under. */
export function boonsOf(fighter: Fighter): BoonGiven[] {
  return fighter.effects.flatMap((one) => (one.boon ? [one.boon] : []));
}

/** Whether one of a creature's boons holds something. */
export function hasBoon(fighter: Fighter, key: keyof BoonGiven): boolean {
  return boonsOf(fighter).some((boon) => Boolean(boon[key]));
}

/** The trait of a creature that does something the rules here know. */
export function traitOf(fighter: Fighter, does: TraitName): CreatureTrait | undefined {
  return fighter.creature.traits?.find((trait) => trait.does === does);
}

/** Armour class, with what spells do to it. */
export function armourOf(fighter: Fighter): number {
  const dex = Math.floor((fighter.creature.scores[1] - 10) / 2);
  let ac = fighter.creature.ac;
  let more = 0;
  for (const boon of boonsOf(fighter)) {
    if (boon.acBase) ac = Math.max(ac, boon.acBase + dex);
    if (boon.ac) more += boon.ac;
  }
  ac += more;
  for (const boon of boonsOf(fighter)) if (boon.acLeast) ac = Math.max(ac, boon.acLeast);
  return ac;
}

/** The bonus a creature adds to a save. */
export function saveBonusOf(fighter: Fighter, ability: Ability): number {
  const at = { str: 0, dex: 1, con: 2, int: 3, wis: 4, cha: 5 }[ability];
  return (fighter.creature.saves[at] ?? 0) - exhaustionOf(fighter) * 2;
}

/** How many levels of exhaustion a creature has. */
export function exhaustionOf(fighter: Fighter): number {
  return fighter.effects.filter((one) => one.condition === 'exhaustion').length;
}

/** Whether a creature flies about the fight. */
export function flies(fighter: Fighter): boolean {
  return (fighter.creature.speed.fly ?? 0) > 0 || hasBoon(fighter, 'fly');
}

/** The feet a creature may move in a turn, dashing left out. */
export function speedOf(battle: Battle, fighter: Fighter): number {
  if (!isUp(fighter) || fighter.idle || hasAnyOf(fighter, ROOTED)) return 0;
  if (battle.edition === '5.1' && hasCondition(fighter, 'stunned')) return 0;
  const { speed } = fighter.creature;
  let feet = Math.max(speed.walk ?? 0, speed.fly ?? 0);
  let times = 1;
  for (const boon of boonsOf(fighter)) {
    if (boon.fly) feet = Math.max(feet, boon.fly);
    if (boon.speed) feet += boon.speed;
    if (boon.speedTimes !== undefined) times *= boon.speedTimes;
  }
  for (const one of fighter.effects) if (one.name === SLOWED) feet -= 10;
  return Math.max(0, Math.floor((feet * times) / 5) * 5 - exhaustionOf(fighter) * 5);
}

/** The name of the effect that takes ten feet off a speed. */
export const SLOWED = 'slowed';

/** The feet a creature has left to move this turn. */
export function feetLeft(battle: Battle, fighter: Fighter): number {
  const speed = speedOf(battle, fighter);
  if (speed === 0) return 0;
  return Math.max(0, speed + fighter.spent.dashed - fighter.spent.feet);
}

/** Whether a creature finds out one who goes unseen, being sharper than the other is quiet; `duller` so much less so. */
export function findsOut(fighter: Fighter, { hidden }: Fighter, duller = 0): boolean {
  return hidden === undefined || hidden < fighter.creature.passivePerception - duller;
}

/**
 * Whether a creature can see another, for the light, for what hides it, and for what is between: a
 * spell that heavily obscures where it lies hides whoever is in it from anybody, and anybody in it from
 * whoever is not, as it does what is past it, unless it is felt for rather than seen.
 */
export function canSee(battle: Battle, fighter: Fighter, other: Fighter): boolean {
  const feet = feetBetween(battle.ground.grid, fighter, other);
  const senses = fighter.creature.senses ?? {};
  if (other.gone) return false;
  if (!hasLine(battle.ground, fighter, other)) return false;
  if (feet <= (senses.blindsight ?? 0) || feet <= (senses.tremorsense ?? 0)) return true;
  if (hasCondition(fighter, 'blinded')) return false;
  if (isObscuredBetween(battle, fighter, other)) return false;
  if (feet <= (senses.truesight ?? 0)) return true;
  if (hasCondition(other, 'invisible')) return false;
  if (!findsOut(fighter, other)) return false;
  if (!groundIs(battle.ground, other.at, GROUND.dark) || isLitBySpell(battle, other.at)) return true;
  return feet <= (senses.darkvision ?? 0);
}

/** Whether a spell left sheds light on a cell: over all its area, or so many feet around its middle, walls keeping it out. */
function isLitBySpell(battle: Battle, cell: number): boolean {
  const spot = { at: cell, span: 1 };
  return battle.standing.some(({ spell, cells, centre }) => {
    const lights = battle.spellOf(spell)?.stays?.lights;
    if (lights === 'area') return cells?.includes(cell) === true;
    if (lights === undefined || centre === undefined) return false;
    const middle = { at: centre, span: 1 };
    return feetBetween(battle.ground.grid, middle, spot) <= lights && hasLine(battle.ground, middle, spot);
  });
}

/** Whether a spell that heavily obscures where it lies stands on either of two creatures, or between them. */
function isObscuredBetween(battle: Battle, fighter: Fighter, other: Fighter): boolean {
  const fog = new Set<number>();
  for (const standing of battle.standing) {
    if (!standing.cells || battle.spellOf(standing.spell)?.obscures !== 'heavy') continue;
    for (const cell of standing.cells) fog.add(cell);
  }
  if (fog.size < 1) return false;
  const { grid } = battle.ground;
  const inFog = (one: Fighter) => footprintOf(grid, one).some((cell) => fog.has(cell));
  return inFog(fighter) || inFog(other) || lineMeets(grid, fighter, other, fog);
}

/** Whether something frightens a creature that it can see. */
export function isCowed(battle: Battle, fighter: Fighter): boolean {
  return fighter.effects.some((one) => {
    if (one.condition !== 'frightened') return false;
    const source = fighterOf(battle, one.from);
    return !source || (isUp(source) && hasLine(battle.ground, fighter, source));
  });
}

/** Whether one creature may not turn on another, being charmed by it. */
export function isCharmedBy(fighter: Fighter, other: Fighter): boolean {
  return fighter.effects.some((one) => one.condition === 'charmed' && one.from === other.id);
}

/** Takes back what effects that are over had added to the most hit points a creature has. */
export function takeBackLent(fighter: Fighter, over: readonly EffectOn[]): void {
  for (const { boon } of over) fighter.maxHp -= boon?.hp ?? 0;
  fighter.hp = Math.min(fighter.hp, fighter.maxHp);
}

/**
 * Takes effects off a creature, telling of the ones that mattered.
 *
 * A condition another effect still brings is not told of as gone.
 */
export function dropEffects(fighter: Fighter, which: (effect: EffectOn) => boolean): Beat[] {
  const dropped = fighter.effects.filter(which);
  if (dropped.length === 0) return [];
  fighter.effects = fighter.effects.filter((one) => !dropped.includes(one));
  takeBackLent(fighter, dropped);
  const beats: Beat[] = [];
  const shaped = dropped.find((one) => one.shapes);
  if (shaped && !fighter.effects.some((one) => one.shapes)) beats.push(...unshape(fighter, shaped.name));
  if (dropped.some((one) => one.binds) && !fighter.effects.some((one) => one.binds)) beats.push(...vanish(fighter));
  const swayed = dropped.find((one) => one.sways);
  if (swayed && fighter.home !== undefined && !fighter.effects.some((one) => one.sways)) {
    fighter.side = fighter.home;
    fighter.home = undefined;
    beats.push({ is: 'sway', who: fighter.id, by: swayed.from, on: false });
  }
  const told = new Set<string>();
  for (const one of dropped) {
    const gone = [...(one.condition ? [one.condition] : []), ...(one.boon?.conditions ?? [])];
    for (const condition of gone) {
      if (told.has(condition) || hasCondition(fighter, condition)) continue;
      told.add(condition);
      beats.push({ is: 'condition', who: fighter.id, name: one.name, condition, on: false });
    }
    if (gone.length === 0 && one.boon && !told.has(one.name)) {
      told.add(one.name);
      beats.push({ is: 'boon', who: fighter.id, name: one.name, on: false });
    }
  }
  return beats;
}

/**
 * Has time go by with no fight on for what binds those called up to their spells and keeps those in another
 * shape there, which nothing else counts down then: so many rounds, at the end of which those whose time is
 * up go, or take their own shape back.
 */
export function wearBetweenFights(fighters: readonly Fighter[], rounds: number): Beat[] {
  const beats: Beat[] = [];
  for (const fighter of fighters) {
    if (fighter.dead) continue;
    const timed = fighter.effects.filter((one) => (one.binds || one.shapes) && one.turns !== undefined);
    for (const one of timed) one.turns = one.turns! - rounds;
    beats.push(...dropEffects(fighter, (one) => timed.includes(one) && one.turns! <= 0));
  }
  return beats;
}

/** Gives a creature its own shape back, where it is in another. */
export function unshape(fighter: Fighter, name: string): Beat[] {
  if (!fighter.form) return [];
  if (fighter.unshaped) {
    fighter.creature = fighter.unshaped;
    fighter.span = CELLS_OF_SIZE[fighter.unshaped.size];
  }
  fighter.form = undefined;
  fighter.unshaped = undefined;
  return [{ is: 'shape', who: fighter.id, name, into: null }];
}

/** Takes one who was called up out of the world for good, as what called it ends or it drops. */
export function vanish(fighter: Fighter): Beat[] {
  if (fighter.dead) return [];
  fighter.hp = 0;
  fighter.dead = true;
  fighter.effects = [];
  return [{ is: 'vanish', who: fighter.id }];
}

/**
 * Turns those a creature called up that do not go as it stops concentrating against its side: they stay as
 * long as they would have, under nobody.
 */
function turnLoose(battle: Battle, fighter: Fighter): Beat[] {
  const beats: Beat[] = [];
  for (const other of battle.fighters) {
    const bound = other.effects.find((one) => one.binds && one.turnsOn && one.held && one.from === fighter.id);
    if (!bound || other.dead) continue;
    other.effects = other.effects.filter((one) => one !== bound);
    other.side = fighter.side === 'party' ? 'foes' : 'party';
    other.calledBy = undefined;
    beats.push({ is: 'turnOn', who: other.id });
  }
  return beats;
}

/** Ends what a creature was holding by concentrating, wherever it lies. */
export function stopHolding(battle: Battle, fighter: Fighter): Beat[] {
  const spell = fighter.holding;
  if (!spell) return [];
  fighter.holding = undefined;
  const beats: Beat[] = [{ is: 'lose', who: fighter.id, spell }, ...turnLoose(battle, fighter)];
  dropStanding(battle, (one) => !(one.held && one.from === fighter.id));
  for (const other of battle.fighters) {
    beats.push(...dropEffects(other, (one) => one.held === true && one.from === fighter.id));
    if (other.gone && !other.effects.some((one) => one.name === GONE)) {
      other.gone = undefined;
      beats.push({ is: 'back', who: other.id });
    }
  }
  return beats;
}

/** The name of the effect that keeps a creature out of the world. */
export const GONE = 'gone';

/** Lets go of whatever a creature has hold of, once it can no longer hold on or they are parted. */
export function letGo(battle: Battle, holder: Fighter): Beat[] {
  const reach = Math.max(
    5,
    ...(holder.creature.actions ?? []).map((one) => (one.kind === 'attack' ? (one.reach ?? 5) : 5))
  );
  const beats: Beat[] = [];
  for (const other of battle.fighters) {
    const held = other.effects.some((one) => one.condition === 'grappled' && one.from === holder.id);
    if (!held) continue;
    if (canAct(holder) && feetBetween(battle.ground.grid, holder, other) <= reach) continue;
    beats.push(
      ...dropEffects(
        other,
        (one) => one.from === holder.id && (one.condition === 'grappled' || one.until === 'grapple')
      )
    );
  }
  return beats;
}
