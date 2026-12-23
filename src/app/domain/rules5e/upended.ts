import { harmOfFall, strikeEnd } from '@axe/domain/rules5e/aloft';
import type { Battle, Beat, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { canAct, fighterOf, flies, laysCondition, spellLeft } from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintOf,
  GROUND,
  groundIs,
} from '@axe/domain/rules5e/battle-ground';
import { headroomOf } from '@axe/domain/rules5e/ceilings';
import { dropEffects, isChained } from '@axe/domain/rules5e/conditions';
import { catchFalling } from '@axe/domain/rules5e/feather-falls';
import { askSaves, letGoAll } from '@axe/domain/rules5e/harm';
import { magicOf, type Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { isUnmoved } from '@axe/domain/rules5e/spell-proof';
import { openCells } from '@axe/domain/rules5e/wards';

/** What a spell that turns what is down up side up left, and on whose behalf. */
interface Upending {
  readonly standing: StandingSpell;
  readonly spell: Spell;
  readonly caster: Fighter;
  /** How many feet up the top of its area is. */
  readonly top: number;
  readonly cells: ReadonlySet<number>;
}

/** One that fell up against a ceiling, and how many feet it fell. */
interface Struck {
  readonly one: Fighter;
  readonly feet: number;
}

/** Every spell left that has whatever is in its area fall up (see `Spell.upends`). */
function upendingIn(battle: Battle): Upending[] {
  return battle.standing.flatMap((standing) => {
    const spell = spellLeft(battle.spellOf, standing);
    const caster = fighterOf(battle, standing.from);
    if (!spell?.upends || !caster) return [];
    const cells = new Set(openCells(battle, standing));
    return [{ standing, spell, caster, top: spell.area?.high ?? 0, cells }];
  });
}

/**
 * Has those in the areas where down is up fall to the top of them, whether they were there as the spell was cast or
 * have come since, the dead as well: all but one that holds on to something fixed within its reach, by a dexterity
 * save, or that something already keeps on the ground. Where a ceiling is in the way they strike that as they would the
 * ground, and go about on it from then on, but for what flies. One holds on for as long as there is something for it to
 * hold as it goes, and it can. Those the spell had are let go of as they are out of its area, to fall as they may (see
 * `letFall`).
 */
export function settleUpended(battle: Battle, draw: Draw): Beat[] {
  const struck: Struck[] = [];
  const beats = upendingIn(battle).flatMap((upending) =>
    battle.fighters.flatMap((one) => settleOne(battle, upending, one, struck, draw))
  );
  const falling = struck.map(({ one, feet }) => ({ one, dice: harmOfFall(one, feet) }));
  beats.push(...catchFalling(battle, falling, draw));
  for (const { one, feet } of struck) beats.push(...strikeEnd(battle, one, harmOfFall(one, feet), draw, 'ceiling'));
  return beats.some(({ is }) => is === 'upended') ? [...beats, ...letGoAll(battle)] : beats;
}

/**
 * Has one fall up to the top of an area, or to the ceiling under that, which it is `struck` by with those before it.
 */
function fallUp(battle: Battle, { spell, top }: Upending, one: Fighter, struck: Struck[]): Beat[] {
  const high = highestIn(battle, top, one);
  const from = one.up ?? 0;
  const up = Math.max(from, high);
  one.overhead = (high < top && up > 0 && !flies(one)) || undefined;
  if (up === from) return [];
  one.up = up;
  if (high >= top) return [{ is: 'upended', who: one.id, name: spell.id, up }];
  struck.push({ one, feet: up - from });
  return [{ is: 'upended', who: one.id, name: spell.id, up, ceiling: true }];
}

/** How many feet up what falls up in an area comes to be: at the top of it, or at the ceiling where that is lower. */
function highestIn({ ground }: Battle, top: number, one: Footing): number {
  return Math.min(top, headroomOf(ground, one));
}

/**
 * Has one that fell up go farther up where nothing keeps it so low any more, as from under one ceiling out under a
 * higher one; and tells whether it goes about on the ceiling now, which one that flies does not.
 */
function fallOn(
  battle: Battle,
  upending: Upending,
  one: Fighter,
  isMine: (effect: EffectOn) => boolean,
  struck: Struck[]
): Beat[] {
  const isFree = !flies(one) && !one.effects.some((effect) => effect.holdsUp === true && !isMine(effect));
  const high = highestIn(battle, upending.top, one);
  if (isFree && (one.up ?? 0) < high) return fallUp(battle, upending, one, struck);
  one.overhead = (isFree && high < upending.top) || undefined;
  return [];
}

function settleOne(battle: Battle, upending: Upending, one: Fighter, struck: Struck[], draw: Draw): Beat[] {
  const { spell, standing, caster } = upending;
  const isMine = (effect: EffectOn): boolean =>
    effect.name === spell.id && effect.from === caster.id && (effect.holdsUp === true || effect.grips === true);
  const had = one.effects.find(isMine);
  if (!isCaught(battle, upending, one)) return had ? dropEffects(one, isMine) : [];
  if (had?.holdsUp) return fallOn(battle, upending, one, isMine, struck);
  const mayHold = canAct(one) && isByFixed(battle, one);
  if (had && mayHold) return [];
  const beats = had ? dropEffects(one, isMine) : [];
  if (isAnchored(battle, one)) return beats;
  const from = { name: spell.id, from: caster.id, until: 'spell' as const, held: standing.held };
  if (!had && mayHold) {
    const by = { name: spell.id, ...magicOf(spell), level: standing.level, dc: standing.dc };
    const saved = askSaves(battle, caster, [one], { save: 'dex', dc: standing.dc }, by, draw);
    beats.push(...saved);
    if (saved.some((beat) => beat.is === 'saveSure' || (beat.is === 'save' && beat.made))) {
      one.effects.push({ ...from, grips: true });
      return beats;
    }
  }
  one.effects.push({ ...from, holdsUp: true });
  return [...beats, ...fallUp(battle, upending, one, struck)];
}

/** Whether a creature is in the area of a spell that has it fall up, and the spell does anything to it. */
function isCaught(battle: Battle, { standing, spell, cells, top }: Upending, one: Fighter): boolean {
  const up = one.up ?? 0;
  if (one.gone || one.within !== undefined || up < 0 || up > top) return false;
  if (!footprintOf(battle.ground.grid, one).some((cell) => cells.has(cell))) return false;
  return !isUnmoved(battle, one, standing.from, { name: spell.id, level: standing.level });
}

/**
 * How many feet up what lies loose on a cell is, where down is up: up on the ceiling there, or at the top of the area;
 * and nothing for what lies on the ground.
 */
export function lyingUp(battle: Battle, at: number): number {
  const over = upendingIn(battle).filter(({ cells }) => cells.has(at));
  return Math.max(0, ...over.map(({ top }) => highestIn(battle, top, { at, span: 1 })));
}

/** Whether there is anything fixed for a creature to hold on to within its reach: a wall, or a door. */
export function isByFixed({ ground }: Battle, one: Footing): boolean {
  const { grid, cells } = ground;
  const [col, row] = [one.at % grid.cols, Math.floor(one.at / grid.cols)];
  for (let down = -1; down <= one.span; down++) {
    for (let across = -1; across <= one.span; across++) {
      const [x, y] = [col + across, row + down];
      if (x < 0 || y < 0 || x >= grid.cols || y >= grid.rows) continue;
      const at = y * grid.cols + x;
      if (at >= cells.length || !groundIs(ground, at, GROUND.solid | GROUND.door)) continue;
      if (feetBetween(grid, one, { at, span: 1 }) <= FEET_A_CELL) return true;
    }
  }
  return false;
}

/** Whether something keeps a creature on the ground: what a spell has growing or stuck there holding it. */
export function isAnchored(battle: Battle, fighter: Fighter): boolean {
  if (isChained(fighter)) return true;
  return fighter.effects.some(
    (one) => laysCondition(one, 'restrained') && battle.spellOf(one.name)?.stays?.as === 'zone' && !one.holdsUp
  );
}

/**
 * Whether the cells a creature of its own will goes over would have it fall up, for all it knows (see `settleUpended`):
 * those of an area it is not in the air over already, with nothing fixed by them. Nothing where there are none.
 */
export function upendingAt(battle: Battle, one: Fighter): ((to: number) => boolean) | undefined {
  const areas = upendingIn(battle).filter(
    ({ spell, caster }) =>
      !one.effects.some((effect) => effect.holdsUp && effect.name === spell.id && effect.from === caster.id)
  );
  if (areas.length === 0 || isAnchored(battle, one)) return undefined;
  const { grid } = battle.ground;
  return (to) => {
    const spot = { at: to, span: one.span };
    const under = footprintOf(grid, spot);
    return areas.some(({ cells }) => under.some((cell) => cells.has(cell))) && !isByFixed(battle, spot);
  };
}

/**
 * Whether a caster does well to let go of what it concentrates on now for whoever it holds up to fall: where that is
 * some foe that does not fly, and no friend is up there with it.
 */
export function mayDropAll(battle: Battle, caster: Fighter): boolean {
  const own = upendingIn(battle).find((one) => one.caster === caster && one.spell.id === caster.holding);
  if (!own) return false;
  const up = battle.fighters.filter(
    (one) => !one.dead && !one.gone && !flies(one) && one.effects.some((it) => it.holdsUp && it.name === own.spell.id)
  );
  return up.some((one) => one.side !== caster.side) && up.every((one) => one.side !== caster.side);
}
