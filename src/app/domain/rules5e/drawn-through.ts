import { decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, BattleSide, Beat, Fighter, StandingWall } from '@axe/domain/rules5e/battle';
import { fighterFrom, homeOf } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, hasRoom } from '@axe/domain/rules5e/battle-ground';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { turnAgainst, vanish } from '@axe/domain/rules5e/conditions';
import { groundShutTo } from '@axe/domain/rules5e/forbidden-ground';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { CELLS_OF_SIZE } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import { bringIn, calledBy } from '@axe/domain/rules5e/summons';

/** Who drew one through a gate by its name and which side that one was of, and whether it has settled what it does. */
export interface Drawn {
  readonly by: string;
  readonly side: BattleSide;
  readonly spell: string;
  readonly settled?: true;
}

/** What one drawn through a gate does about it: it turns on whoever did that, helps that one, or leaves. */
export type DrawnDoes = 'attacks' | 'helps' | 'leaves';

/** What it may do but leave, by what that is called. */
const DOES: Record<Exclude<DrawnDoes, 'leaves'>, HouseName> = { attacks: 'turn-on-caller', helps: 'help-caller' };

/** Whether a creature is good or evil, where it is either. */
function bentOf({ alignment }: Pick<Creature, 'alignment'>): 'good' | 'evil' | undefined {
  if (/\bgood\b/i.test(alignment)) return 'good';
  return /\bevil\b/i.test(alignment) ? 'evil' : undefined;
}

/**
 * What a creature drawn through a gate does of its own nature: it helps one as good or as evil as it is, and one that is
 * good helps whoever is not evil; it turns on anybody else, and leaves where it is neither good nor evil itself.
 */
export function doesByNature(one: Pick<Creature, 'alignment'>, caster: Pick<Creature, 'alignment'>): DrawnDoes {
  const [own, theirs] = [bentOf(one), bentOf(caster)];
  if (!own) return 'leaves';
  return own === theirs || (own === 'good' && theirs !== 'evil') ? 'helps' : 'attacks';
}

/** The free space nearest to a gate that a creature has room at, before the side it is gone through from where it can be. */
function placeBy(battle: Battle, one: Fighter, { cells, side = [] }: StandingWall): number | undefined {
  const { ground, fighters, about = [] } = battle;
  const { grid } = ground;
  const up = [...fighters, ...about].filter(({ dead, gone }) => !dead && !gone);
  const taken = new Set([...cells, ...up.flatMap((other) => footprintOf(grid, other))]);
  const before = new Set(side);
  const flies = (one.creature.speed.fly ?? 0) > 0;
  let best: { at: number; off: number } | undefined;
  for (const at of ground.cells.keys()) {
    const spot = { at, span: one.span };
    if (!hasRoom(ground, spot, flies)) continue;
    const under = footprintOf(grid, spot);
    if (under.some((cell) => taken.has(cell)) || groundShutTo(battle, null, { ...one, at })) continue;
    const feet = Math.min(...cells.map((cell) => feetBetween(grid, spot, { at: cell, span: 1 })));
    const middle = feetBetween(grid, spot, { at: cells[Math.floor(cells.length / 2)], span: 1 });
    const off = feet * 1000 + (under.some((cell) => before.has(cell)) ? 0 : 500) + middle;
    if (!best || off < best.off) best = { at, off };
  }
  return best?.at;
}

/**
 * Draws the creature a caster named through the gate it has just opened: it comes to the free space nearest to that, and
 * nobody has any power over it. It is on its caster's side or against that by its nature till its first turn begins, as
 * which it settles what it does (see {@link settleDrawn}). Nothing where the gate did not come to stand.
 */
export function drawThrough(battle: Battle, caster: Fighter, cast: SpellCast, draw: Draw): Beat[] {
  const { spell } = cast;
  if (!spell.summon?.drawn) return [];
  const gate = battle.standing
    .filter(({ from, spell: id, wall }) => wall && from === caster.id && id === spell.id)
    .at(-1);
  const [named] = calledBy(battle, caster, cast);
  if (!gate?.wall || !named) return [];
  const { creature, called } = named;
  const as = fighterFrom('', homeOf(caster), creature, caster.at, CELLS_OF_SIZE[creature.size], 0);
  const at = placeBy(battle, as, gate.wall);
  if (at === undefined) return [];
  const initiative = rollDie(20, draw) + creature.initiative;
  const { fighter, beat } = bringIn(battle, caster, named, { at, initiative, spell: spell.id }, draw);
  fighter.called = called;
  fighter.drawn = { by: caster.id, side: homeOf(caster), spell: spell.id };
  const beats: Beat[] = [{ ...beat, drawn: true }];
  return doesByNature(creature, caster.creature) === 'attacks' ? [...beats, ...turnTo(fighter, 'attacks')] : beats;
}

/** Whether one drawn through a gate is on the side of whoever did that. */
function isWith(fighter: Fighter): boolean {
  return homeOf(fighter) === fighter.drawn?.side;
}

/** Has one drawn through a gate do what it means to about whoever drew it, changing sides where that takes it. */
function turnTo(fighter: Fighter, does: DrawnDoes): Beat[] {
  const { by } = fighter.drawn!;
  const beat = { is: 'gated' as const, who: fighter.id, by, does };
  if (does === 'leaves') {
    vanish(fighter);
    return [beat];
  }
  if ((does === 'helps') === isWith(fighter)) return [beat];
  turnAgainst(fighter);
  return [{ ...beat, turns: true }];
}

/**
 * Has one that was drawn through a gate settle, as its first turn begins, on what it does about that: whoever plays it
 * says so, and by itself it goes by its nature (see {@link doesByNature}).
 */
export function settleDrawn(battle: Battle, fighter: Fighter): Beat[] {
  const { drawn } = fighter;
  if (!drawn || drawn.settled || fighter.dead) return [];
  fighter.drawn = { ...drawn, settled: true };
  const about = { is: 'drawn' as const, who: drawn.by, name: drawn.spell };
  const options = Object.entries(DOES).map(([id, name]) => ({ id, name }));
  const caster = [...battle.fighters, ...(battle.about ?? [])].find(({ id }) => id === drawn.by);
  const itself = (): string => {
    if (!isWith(fighter)) return 'attacks';
    const does = doesByNature(fighter.creature, caster?.creature ?? { alignment: '' });
    return does === 'leaves' ? PASS : does;
  };
  const picked = decide(battle, fighter, about, options, itself);
  const does = picked === 'attacks' || picked === 'helps' ? picked : 'leaves';
  return does === 'attacks' && !isWith(fighter) ? [] : turnTo(fighter, does);
}

/**
 * Has those drawn through a gate who are with whoever did that leave while no fight is on: one that helps once the gate
 * is no more, and one that would not have at once.
 */
export function leaveInPeace(battle: Battle): Beat[] {
  const all = [...battle.fighters, ...(battle.about ?? [])];
  return all.flatMap((one): Beat[] => {
    const { drawn, creature, dead } = one;
    if (!drawn || dead || !isWith(one)) return [];
    const isOpen = battle.standing.some(({ from, spell, wall }) => wall && from === drawn.by && spell === drawn.spell);
    const caster = all.find(({ id }) => id === drawn.by)?.creature ?? { alignment: '' };
    const helps = drawn.settled === true || doesByNature(creature, caster) === 'helps';
    return isOpen && helps ? [] : turnTo(one, 'leaves');
  });
}
