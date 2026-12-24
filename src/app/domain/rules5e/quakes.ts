import { type AskOption, decide, decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, isStillCreature, settleBack } from '@axe/domain/rules5e/battle';
import {
  cellsOfArea,
  FEET_A_CELL,
  feetBetween,
  footprintOf,
  GROUND,
  groundIs,
} from '@axe/domain/rules5e/battle-ground';
import { rollToHold } from '@axe/domain/rules5e/battle-rolls';
import { areaOfSpell } from '@axe/domain/rules5e/blows';
import { stopHolding } from '@axe/domain/rules5e/conditions';
import { FISSURE_CELLS, type FissureLine, fissureLines, isAlongside } from '@axe/domain/rules5e/fissure-lines';
import { askSaves } from '@axe/domain/rules5e/harm';
import { type HitEffect, magicOf, type Quake, type Spell } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import { fallIn, groundAfter, type Snare } from '@axe/domain/rules5e/snares';
import { catchBy } from '@axe/domain/rules5e/standing-spells';
import { isOffGround } from '@axe/domain/rules5e/trodden-ground';
import { harmSection, sectionsIn, type StruckSection } from '@axe/domain/rules5e/wall-sections';

/** What a structure takes each time the ground shakes, and what it takes to climb out of what comes of it. */
const SHAKEN = 50;
const RUBBLE_DC = 20;

/** How much more a friend in a fissure counts against it than a foe counts for it. */
const FRIENDS_WEIGH = 1.3;

/** A quake going on, whoever keeps it going, and the spell it is of. */
interface Shaking {
  readonly standing: StandingSpell;
  readonly caster: Fighter;
  readonly spell: Spell;
  readonly quakes: Quake;
}

function shakingOf(battle: Battle, standing: StandingSpell): Shaking | undefined {
  const spell = battle.spellOf(standing.spell);
  const caster = fighterOf(battle, standing.from);
  return spell?.quakes && caster ? { standing, caster, spell, quakes: spell.quakes } : undefined;
}

/**
 * What a quake does as it begins, besides asking its save: it shakes the structures there, and by the older rules
 * whoever concentrates on something with its feet on the ground there, who makes a constitution save or stops.
 */
export function beginQuake(battle: Battle, standing: StandingSpell, draw: Draw): Beat[] {
  const shaking = shakingOf(battle, standing);
  if (!shaking) return [];
  const beats = shake(battle, shaking, draw);
  if (!shaking.quakes.loosens) return beats;
  for (const one of standingIn(battle, new Set(standing.cells))) {
    if (one.holding === undefined) continue;
    const { made, beat } = rollToHold(battle, one, one.holding, standing.dc, standing.from, draw);
    beats.push(beat, ...(made ? [] : stopHolding(battle, one)));
  }
  return beats;
}

/** All that a quake does that is over at once, but for its save (see {@link beginQuake} and `Quake.when`). */
export function quakeOnce(battle: Battle, standing: StandingSpell, draw: Draw): Beat[] {
  const shaking = shakingOf(battle, standing);
  return shaking ? [...beginQuake(battle, standing, draw), ...openFissures(battle, shaking, draw)] : [];
}

/**
 * What the quakes a caster keeps going do as a turn of it starts or ends: as it ends, everybody on the ground there
 * makes the save of the spell again; and at the time each book has it, the fissures open, the once, and the structures
 * shake.
 */
export function quakeOn(battle: Battle, caster: Fighter, when: 'start' | 'end', draw: Draw): Beat[] {
  return [...battle.standing].flatMap((standing): Beat[] => {
    const shaking = standing.from === caster.id ? shakingOf(battle, standing) : undefined;
    if (!shaking) return [];
    const beats: Beat[] = [];
    if (when === 'end')
      for (const one of battle.fighters) beats.push(...catchBy(battle, standing, one, draw, 'sourceEnd'));
    if (shaking.quakes.when !== when || !battle.standing.includes(standing)) return beats;
    if (!standing.opened) beats.push(...openFissures(battle, shaking, draw));
    return [...beats, ...shake(battle, shaking, draw)];
  });
}

/** The creatures, up or fallen, that some cells bear. */
function standingIn(battle: Battle, cells: ReadonlySet<number>): Fighter[] {
  const { grid } = battle.ground;
  return battle.fighters.filter(
    (one) => isStillCreature(one) && !isOffGround(one) && footprintOf(grid, one).some((cell) => cells.has(cell))
  );
}

/**
 * Opens the fissures of a quake, a d6 of them, each ten feet wide, a d10 times ten feet deep, or as many and as deep as
 * is told (see `Quake.fissures`), and running from one edge of its area to another (see `fissureLines`): each where its
 * caster puts it by the newer rules, where that has any open at all, and anywhere by the older, bringing down what
 * stands over them. Whoever is where one opens makes a dexterity save, to go with its edge as it does, or falls in.
 * They stay when the quake is over.
 */
function openFissures(battle: Battle, shaking: Shaking, draw: Draw): Beat[] {
  const { standing, spell, caster } = shaking;
  const isChosen = battle.edition !== '5.1';
  standing.opened = true;
  let lines = fissureLines(battle, standing, caster);
  if (lines.length < 1 || (isChosen && !hasThemOpen(battle, shaking, lines))) return [];
  const { fissures } = shaking.quakes;
  const count = fissures?.count ?? rollDie(6, draw);
  const beats: Beat[] = [{ is: 'fissures', who: caster.id, spell: spell.id, count }];
  const open: number[] = [];
  for (let nth = 0; nth < count && lines.length > 0; nth++) {
    const line = isChosen
      ? lineFor(battle, shaking, lines, count - nth, open)
      : lines[Math.floor(draw() * lines.length)];
    lines = lines.filter((one) => !isAlongside(line, one));
    open.push(...line.cells);
    beats.push(...openAlong(battle, shaking, line.cells, fissures?.deep ?? rollDie(10, draw) * 10, draw));
  }
  return beats;
}

/** The ground along a strip that a fissure opens in: all but what is solid, or open already. */
function groundAlong({ ground }: Battle, line: readonly number[]): number[] {
  return line.filter((cell) => !groundIs(ground, cell, GROUND.solid | GROUND.gap));
}

/** What a fissure is worth to a caster where it opens: its foes on the ground it opens in, past its friends. */
function worthOfLine(battle: Battle, { side }: Fighter, { cells }: FissureLine): number {
  const over = standingIn(battle, new Set(groundAlong(battle, cells)));
  return over.reduce((sum, one) => sum + (one.side === side ? -FRIENDS_WEIGH : 1), 0);
}

/** Whether the caster of a quake has the ground split at all: left to itself, where any foe is to fall in. */
function hasThemOpen(battle: Battle, { spell: { name }, caster }: Shaking, lines: readonly FissureLine[]): boolean {
  const about = { is: 'fissures', who: caster.id, name } as const;
  const isWorthIt = (): boolean => lines.some((line) => worthOfLine(battle, caster, line) > 0);
  return decides(battle, caster, about, { id: 'fissures', name }, isWorthIt);
}

/**
 * Where the caster of a quake has the next of its fissures open, with so many to go and some open already: left to
 * itself, under the most of its foes past its friends, the first of those as good.
 */
function lineFor(
  battle: Battle,
  { spell: { name }, caster }: Shaking,
  lines: readonly FissureLine[],
  left: number,
  open: readonly number[]
): FissureLine {
  const worths = new Map(lines.map((line) => [line, worthOfLine(battle, caster, line)]));
  const ranked = [...lines].sort((a, b) => worths.get(b)! - worths.get(a)!);
  const options = ranked.map(({ id, runs, cells }): AskOption => {
    return { id, name: '', runs, cell: cells[0], to: cells[cells.length - 1] };
  });
  const about = { is: 'splits', who: caster.id, name, left, cells: [...open] } as const;
  const pick = decide(battle, caster, about, options, () => ranked[0].id);
  return ranked.find(({ id }) => id === pick) ?? ranked[0];
}

/** Opens a fissure along a strip, so many feet deep: the open ground of it, as holes no wider than they are long. */
function openAlong(battle: Battle, shaking: Shaking, line: readonly number[], deep: number, draw: Draw): Beat[] {
  const { standing, spell, caster } = shaking;
  const { cols } = battle.ground.grid;
  const beats = bringDown(battle, shaking, sectionsIn(battle, line, false), Infinity, draw);
  const open = groundAlong(battle, line);
  if (open.length < 1) return beats;
  const over = standingIn(battle, new Set(open));
  const [first] = line;
  const patches = new Map<string, number[]>();
  for (const cell of open) {
    const [across, down] = [(cell % cols) - (first % cols), Math.floor(cell / cols) - Math.floor(first / cols)];
    const key = `${Math.floor(across / FISSURE_CELLS)}/${Math.floor(down / FISSURE_CELLS)}`;
    patches.set(key, [...(patches.get(key) ?? []), cell]);
  }
  battle.snares ??= [];
  const name = `fissure-${battle.snares.length}`;
  const holes = [...patches.values()].map((cells, nth): Snare => ({
    id: `${name}-${nth}`,
    kind: 'fissure',
    cells,
    tier: 0,
    deep,
    known: true,
    sprung: 1,
  }));
  battle.snares.push(...holes);
  battle.ground = groundAfter(battle.ground, holes);
  const gap = new Set(open);
  for (const one of over) {
    const asked = { save: 'dex' as const, dc: standing.dc, fail: {} };
    const saved = askSaves(battle, caster, [one], asked, { name: spell.id, ...magicOf(spell), dc: standing.dc }, draw);
    beats.push(...saved);
    const isClear = saved.some((beat) => beat.is === 'saveSure' || (beat.is === 'save' && beat.made));
    const under = footprintOf(battle.ground.grid, one);
    const hole = holes.find(({ cells }) => cells.some((cell) => under.includes(cell)));
    if (isClear) beats.push(...settleBack(battle, one, gap));
    else if (hole) beats.push(...fallIn(battle, hole, one, draw));
  }
  return beats;
}

/**
 * Shakes the structures in the area of a quake, those that stand on its ground: by the newer rules where its caster has
 * it do so, which one left to itself does where more of them are of the other side than of its own; and any there are
 * where the quake is over at once.
 */
function shake(battle: Battle, shaking: Shaking, draw: Draw): Beat[] {
  const { spell, standing, caster } = shaking;
  const area = areaOfSpell(spell, standing.level);
  if (!area || standing.centre === undefined) return [];
  const cells = cellsOfArea(battle.ground, area, caster, standing.centre, { walls: true });
  const struck = sectionsIn(battle, cells, false);
  if (struck.length < 1) return [];
  const sideOf = ({ standing: { from } }: StruckSection): number =>
    fighterOf(battle, from)?.side === caster.side ? -1 : 1;
  const isWorthIt = (): boolean => struck.reduce((sum, one) => sum + sideOf(one), 0) > 0;
  const about = { is: 'topples', who: caster.id, name: spell.name } as const;
  const isBound = battle.edition === '5.1' || shaking.quakes.when === 'once';
  const does = isBound || decides(battle, caster, about, { id: 'topples', name: spell.name }, isWorthIt);
  return does ? bringDown(battle, shaking, struck, SHAKEN, draw) : [];
}

/**
 * Deals some structures so much, and has what is left of each that comes down fall on whoever is within half its height
 * of it, who makes a dexterity save for half, or is knocked down and buried in it; on nobody where no rubble is told.
 */
function bringDown(
  battle: Battle,
  { spell, standing, caster, quakes }: Shaking,
  struck: readonly StruckSection[],
  amount: number,
  draw: Draw
): Beat[] {
  const { rubble } = quakes;
  const fail: HitEffect | undefined = rubble
    ? {
        damage: [{ dice: rubble, type: 'bludgeoning' }],
        conditions: [{ is: 'prone' }, { is: 'restrained', escape: RUBBLE_DC }],
      }
    : undefined;
  return struck.flatMap((one): Beat[] => {
    const dealt = Math.min(amount, one.section.hp);
    const from = { name: spell.id, by: caster.id };
    const beats = harmSection(battle, one, [{ type: 'bludgeoning', amount: dealt }], from);
    if (one.section.hp > 0 || !fail) return beats;
    const feet = Math.max(FEET_A_CELL, (one.wall.high ?? 0) / 2);
    const near = battle.fighters.filter((each) =>
      one.section.cells.some((at) => feetBetween(battle.ground.grid, each, { at, span: 1 }) <= feet)
    );
    const asked = { save: 'dex' as const, dc: standing.dc, half: true, fail };
    return [...beats, ...askSaves(battle, caster, near, asked, { ...from, ...magicOf(spell), dc: standing.dc }, draw)];
  });
}
