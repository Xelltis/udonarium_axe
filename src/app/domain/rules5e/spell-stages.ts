import { decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterFrom, fighterOf, isUp, spellLeft } from '@axe/domain/rules5e/battle';
import { cellsOfArea, FEET_A_CELL, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { chanceToSave, rollToHold } from '@axe/domain/rules5e/battle-rolls';
import { areaOfSpell, strike } from '@axe/domain/rules5e/blows';
import { stopHolding } from '@axe/domain/rules5e/conditions';
import { isNoLarger } from '@axe/domain/rules5e/fit-for';
import { askSaves, inflict, sharedRollsOf, onRolls, tellOf } from '@axe/domain/rules5e/harm';
import type { AttackAction, Creature, Spell, SpellStage } from '@axe/domain/rules5e/rules-data';
import { DAMAGE_KINDS } from '@axe/domain/rules5e/rules-data';
import { averageOf, type Draw } from '@axe/domain/rules5e/rules-dice';
import { cellsOfStanding } from '@axe/domain/rules5e/standing-spells';
import { harmThings, type StruckThing, thingsIn } from '@axe/domain/rules5e/struck-things';
import { sweepOn } from '@axe/domain/rules5e/waves';

/**
 * What the spells a caster left do as its turn starts: each of them that does something on its caster's later turns
 * comes to the next turn of its own, and does what it does on that one (see `SpellStage`).
 */
export function stageStanding(battle: Battle, caster: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const standing of [...battle.standing]) {
    if (standing.from !== caster.id || !battle.standing.includes(standing)) continue;
    const spell = spellLeft(battle.spellOf, standing);
    if (!spell?.stages) continue;
    const turn = (standing.stage ?? 1) + 1;
    standing.stage = turn;
    const stage = stageOn(spell, turn);
    if (!stage) continue;
    beats.push({ is: 'stage', who: caster.id, spell: standing.spell, turn });
    beats.push(...comeOn(battle, caster, standing, spell, stage, draw));
  }
  return beats;
}

/** What a spell does on a turn of its own, where it does anything on that one. */
export function stageOn(spell: Spell, turn: number): SpellStage | undefined {
  return spell.stages?.find((one) => turn >= one.turn && turn <= (one.last ?? one.turn));
}

/**
 * What a turn of a spell's does: to everybody under it, or to those its caster picks among them, each making the save
 * it asks where it asks one, the dice of it thrown once for them all; to the things in its area besides, or to those of
 * them its caster picks, where it harms them; and to those under it holding a spell, where it distracts them. A wave goes on first, and does it to
 * everybody it had in it or came over (see `sweepOn`).
 */
function comeOn(
  battle: Battle,
  caster: Fighter,
  standing: StandingSpell,
  spell: Spell,
  stage: SpellStage,
  draw: Draw
): Beat[] {
  const { grid } = battle.ground;
  const { dc, turns, held, level } = standing;
  const cells = cellsOfStanding(battle, standing);
  const swept = spell.wave ? sweepOn(battle, caster, standing, spell) : undefined;
  const isUnder = (one: Fighter): boolean => footprintOf(grid, one).some((cell) => cells.has(cell));
  const under = (swept?.whom ?? battle.fighters.filter((one) => !one.dead && !one.gone && isUnder(one))).filter((one) =>
    isNoLarger(one, stage.maxSize)
  );
  const area = stage.objects ? areaOfSpell(spell, level) : undefined;
  const reached =
    area && standing.centre !== undefined
      ? thingsIn(battle, cellsOfArea(battle.ground, area, caster, standing.centre, { walls: true }), false)
      : [];
  const { struck, things } =
    stage.picks === undefined
      ? { struck: under, things: reached }
      : pickedFor(battle, caster, { standing, spell, stage }, under, reached);
  const name = spell.id;
  const told: Beat[] = [];
  const shared = sharedRollsOf(stage, draw, onRolls(battle, caster, { name }, draw, tellOf(told)));
  const bite = biteOf(stage, spell, standing);
  const biter = beastOf(caster, spell, standing);
  const dealt: Beat[] = bite
    ? struck.flatMap((one) => strike(battle, biter, bite, one, draw, { magical: true, origin: biter }))
    : stage.save
      ? askSaves(
          battle,
          caster,
          struck,
          { save: stage.save, dc, fail: stage.fail, half: stage.half },
          { name, spell: true, dc, turns, held, level },
          draw,
          shared
        )
      : struck.flatMap((one) =>
          inflict(
            battle,
            caster,
            one,
            stage.fail,
            { name, by: caster.id, turns, held, level },
            { magical: true, shared },
            draw
          )
        );
  const beats = [...(swept?.beats ?? []), ...told, ...dealt];
  if (things.length > 0) {
    beats.push(...harmThings(battle, caster, things, stage.fail, { by: caster.id, name }, { shared }, draw));
  }
  if (stage.distracts !== undefined) beats.push(...distract(battle, standing, under, stage.distracts, draw));
  return beats;
}

/** What a turn of a spell's strikes those it comes to with, where it does (see `SpellStage.strikes`). */
function biteOf({ strikes, fail }: SpellStage, { id }: Spell, { bonus }: StandingSpell): AttackAction | undefined {
  return strikes
    ? { kind: 'attack', name: id, text: '', to: 'melee', reach: FEET_A_CELL, bonus, hit: fail }
    : undefined;
}

/**
 * What a spell left to strike at those beside it, as a creature of its own: at its own spot, told as its caster's, seen
 * by nobody who does not see the unseen, seeing everything itself, and harmed by nothing.
 */
function beastOf(caster: Fighter, { id }: Spell, { centre }: StandingSpell): Fighter {
  const beast: Creature = {
    id,
    name: id,
    size: 'medium',
    type: 'construct',
    alignment: 'unaligned',
    ac: 10,
    initiative: 0,
    hp: 1,
    hitDice: '1d8',
    speed: { walk: 0 },
    scores: [10, 10, 10, 10, 10, 10],
    saves: [0, 0, 0, 0, 0, 0],
    immune: [...DAMAGE_KINDS],
    senses: { truesight: 120 },
    passivePerception: 10,
    cr: 0,
    xp: 0,
  };
  const made = fighterFrom(caster.id, caster.side, beast, centre ?? caster.at, 1);
  made.effects.push({ name: id, from: caster.id, condition: 'invisible' });
  return made;
}

/**
 * Those a caster picks for a turn of its spell's to strike, so many at most and none twice, one after another: any
 * creature under it the caster knows to be there, and any thing. One left to itself picks its foes, those it is
 * reckoned to harm the most first, what it deals reckoned at no more than they have left, so that one down comes last;
 * and then what holds its friends or is of its foes. What is left over strikes what is nothing to the fight.
 */
function pickedFor(
  battle: Battle,
  caster: Fighter,
  left: { readonly standing: StandingSpell; readonly spell: Spell; readonly stage: SpellStage },
  under: readonly Fighter[],
  reached: readonly StruckThing[]
): { struck: Fighter[]; things: StruckThing[] } {
  const { standing, spell, stage } = left;
  const { picks = 0 } = stage;
  const harm = (stage.fail.damage ?? []).reduce((sum, roll) => sum + averageOf(roll.dice), 0);
  const reckoned = (one: Fighter): number => {
    const made = stage.save
      ? chanceToSave(battle, one, stage.save, standing.dc, { name: standing.spell, by: caster.id, spell: true })
      : 0;
    return Math.min(one.hp + one.tempHp, harm * (1 - made + (stage.half ? made / 2 : 0)));
  };
  const isFoe = (id: string): boolean => (fighterOf(battle, id)?.side ?? caster.side) !== caster.side;
  const known = under.filter((one) => one.side === caster.side || one.hidden === undefined);
  const worths = new Map(known.map((one) => [one.id, reckoned(one)]));
  const foes = known.filter(({ id }) => isFoe(id)).sort((a, b) => worths.get(b.id)! - worths.get(a.id)!);
  const isInTheWay = ({ holds, of, section }: StruckThing): boolean =>
    holds !== undefined ? !isFoe(holds) : isFoe(of ?? section?.standing.from ?? caster.id);
  const own = [...foes, ...reached.filter(isInTheWay)].map(({ id }) => id);
  const names = [...new Set([...own, ...reached.map(({ id }) => id), ...known.map(({ id }) => id)])];
  const picked: string[] = [];
  while (picked.length < Math.min(picks, names.length)) {
    const about = { is: 'bolts' as const, who: caster.id, name: spell.name, left: picks - picked.length };
    const options = names.filter((id) => !picked.includes(id)).map((id) => ({ id, name: spell.name, who: id }));
    const next = decide(battle, caster, about, options, () => own.find((id) => !picked.includes(id)) ?? PASS);
    if (next === PASS) break;
    picked.push(next);
  }
  return {
    struck: picked.flatMap((id) => known.find((one) => one.id === id) ?? []),
    things: picked.flatMap((id) => reached.find((one) => one.id === id) ?? []),
  };
}

/** Has each under a spell that is up and holding a spell roll a constitution save against so much to keep it. */
function distract(battle: Battle, standing: StandingSpell, under: readonly Fighter[], dc: number, draw: Draw): Beat[] {
  return under.flatMap((one) => {
    if (one.holding === undefined || !isUp(one)) return [];
    const save = rollToHold(battle, one, one.holding, dc, standing.from, draw);
    return save.made ? [save.beat] : [save.beat, ...stopHolding(battle, one)];
  });
}
