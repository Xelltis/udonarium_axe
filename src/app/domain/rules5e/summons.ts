import { animate } from '@axe/domain/rules5e/animating';
import type { Battle, Beat, CalledUp, Coming, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { fighterFrom, homeOf, othersAbout } from '@axe/domain/rules5e/battle';
import { type Footing, footprintOf, hasLine, hasRoom } from '@axe/domain/rules5e/battle-ground';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { calledStill, riseOut, type Rising, risingAt } from '@axe/domain/rules5e/called-out-of';
import { movesChosen } from '@axe/domain/rules5e/called-remade';
import { mayAppearAt } from '@axe/domain/rules5e/calling-ground';
import { command } from '@axe/domain/rules5e/commanding';
import { turnAgainst, vanish } from '@axe/domain/rules5e/conditions';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { isOfElement } from '@axe/domain/rules5e/elements';
import { timesPaidFor } from '@axe/domain/rules5e/leisurely';
import { likelyTimes, waysThrough } from '@axe/domain/rules5e/many-blows';
import { sizeMet } from '@axe/domain/rules5e/own-shapes';
import { knownInLife } from '@axe/domain/rules5e/remains';
import type {
  ActionStep,
  Creature,
  CreatureAction,
  Spell,
  SummonAsked,
  SummonWay,
} from '@axe/domain/rules5e/rules-data';
import { CELLS_OF_SIZE, CREATURE_SIZES, proficiencyOf } from '@axe/domain/rules5e/rules-data';
import { averageOf, type Draw, rollDice, rollDie } from '@axe/domain/rules5e/rules-dice';
import { shareResistance } from '@axe/domain/rules5e/shared-resistance';
import { asItStands } from '@axe/domain/rules5e/shared-senses';
import { beAsOriginal, copyOf } from '@axe/domain/rules5e/simulacra';
import { goAsTree, groundWithoutTrees } from '@axe/domain/rules5e/uprooting';

/** How far from where it is aimed a place is looked for, in cells, for one called up. */
const PLACE_RINGS = 8;
/**
 * How much later than its caster one acts that takes its turns right after the caster's: less than there is between any
 * two that act one after another (see `settleTie`).
 */
const AFTER_CASTER = 0.05;
const MARK_LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const MARK_LENGTH = 8;

/** One a spell calls up: what it is written down as, and the creature that makes. */
export interface Called {
  called: CalledUp;
  creature: Creature;
}

function keyed<T>(by: Readonly<Record<string, T>> | undefined, level: number): T | undefined {
  const at = Object.keys(by ?? {})
    .map(Number)
    .filter((one) => one <= level)
    .sort((a, b) => b - a)[0];
  return at === undefined ? undefined : by?.[`${at}`];
}

/** The ways a spell calls creatures up as it is cast at a level, with what the slot above its own adds. */
export function waysAt(asked: SummonAsked, own: number, level: number): SummonWay[] {
  const above = Math.max(0, level - own);
  const times = keyed(asked.more?.times, level) ?? 1;
  return (keyed(asked.at, level) ?? asked.ways).map((way) => ({
    ...way,
    count: way.count * times + (asked.more?.count ?? 0) * above,
    ...(way.cr === undefined ? {} : { cr: way.cr + (asked.more?.cr ?? 0) * above }),
  }));
}

/** What stands between a creature a caster has come and the kind it has that be of, in the way of casting it. */
const OF = '@';

/** What a way of calling somebody up says: which creature, and of what kind where that is chosen too. */
export function readCallWay(way: string): CalledUp {
  const [id, type] = way.split(OF);
  return { id, ...(type ? { type: type as CreatureType } : {}) };
}

/** Whether a spell may call a creature of the books up, by its kind, its size and its element, of no more than a challenge. */
function mayCome({ kinds, maxSize, element }: SummonAsked, one: Creature, cr: number): boolean {
  const largest = maxSize === undefined ? Infinity : CREATURE_SIZES.indexOf(maxSize);
  if (one.swarm || one.cr > cr || (element && !isOfElement(one.id, element))) return false;
  return (kinds?.includes(one.type) ?? true) && CREATURE_SIZES.indexOf(one.size) <= largest;
}

/**
 * The ways a spell whose caster chooses what comes may be cast at a level: one for each creature it may be, as many of
 * them as come of that, and each kind a beast may be of instead (see `SummonAsked.asOne`); of one with a stat block of
 * its own, one for each of those kinds.
 */
export function callWaysOf(
  { bestiary, ground }: Pick<Battle, 'bestiary' | 'ground'>,
  spell: Spell,
  level = spell.level
): { spell: Spell; way: string }[] {
  const { summon: asked } = spell;
  if (!asked) return [];
  const { asOne = [], block, at: _at, more: _more, ...as } = asked;
  if (block) return asOne.map((kind) => ({ spell: { ...spell, summon: { ...asked, form: kind } }, way: kind }));
  const isOf = (one: Creature, cr: number): boolean => asked.kinds !== undefined && mayCome(asked, one, cr);
  const named = new Map<string, { one: Creature; way: SummonWay }>();
  for (const { ids = [], cr, ...way } of waysAt(asked, spell.level, level)) {
    if (way.outdoors && !ground.outdoors) continue;
    const those = [
      ...ids.flatMap((id) => bestiary?.of({ id }) ?? []),
      ...(cr === undefined ? [] : (bestiary?.all ?? []).filter((one) => isOf(one, cr))),
    ];
    for (const one of those) if (!named.has(one.id)) named.set(one.id, { one, way: { ...way, ids: [one.id] } });
  }
  return [...named.values()].flatMap(({ one, way }) => {
    return (asOne.length > 0 && one.type === 'beast' ? asOne : [undefined]).map((type) => ({
      spell: { ...spell, summon: { ...as, ways: [way], ...(type ? { type } : {}) } },
      way: type ? `${one.id}${OF}${type}` : one.id,
    }));
  });
}

/** What a single action deals to one it lands on, on the average. */
export function harmOf(action: CreatureAction | undefined): number {
  if (!action) return 0;
  if (action.kind === 'attack') return (action.hit?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), 0);
  if (action.kind === 'save') return (action.fail?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), 0);
  return 0;
}

/** What each creature deals in a round, which is so for as long as it is that creature. */
const HARM_A_ROUND = new WeakMap<Creature, number>();

/** What a creature deals in a round where all it does lands: its attack of several blows, or the hardest of its blows. */
export function harmARound(creature: Creature): number {
  let harm = HARM_A_ROUND.get(creature);
  if (harm === undefined) HARM_A_ROUND.set(creature, (harm = harmOfRound(creature)));
  return harm;
}

function harmOfRound({ actions = [] }: Creature): number {
  const named = (name: string): CreatureAction | undefined => actions.find((one) => one.name === name);
  const harmed = (step: ActionStep): number =>
    likelyTimes(step) * Math.max(0, ...step.of.map((name) => harmOf(named(name))));
  const several = actions.flatMap((one) =>
    one.kind === 'multi' ? waysThrough(one).map((steps) => steps.reduce((sum, step) => sum + harmed(step), 0)) : []
  );
  return Math.max(0, ...several, ...actions.map(harmOf));
}

/** How much a creature is good for beside somebody: what it deals, and what it takes to bring down. */
export function mightOf(creature: Creature): number {
  return harmARound(creature) + creature.hp / 4;
}

function strongest(creatures: readonly Creature[]): Creature | undefined {
  return [...creatures].sort((a, b) => mightOf(b) - mightOf(a) || b.cr - a.cr || a.id.localeCompare(b.id))[0];
}

/**
 * Those a caster calls up by a spell as it casts it: the stat block of the spell, or of the ways it may call
 * creatures of the books the one that brings most, the strongest there is of each. How many come is thrown for with the
 * dice, where any are given for that, or else is what those come to on the average.
 */
export function calledBy(battle: Battle, caster: Fighter, cast: SpellCast, draw?: Draw): Called[] {
  const { summon: asked, level: own } = cast.spell;
  const { bestiary } = battle;
  if (!asked || !bestiary) return [];
  const many = asked.perPlus ? Math.max(1, cast.plus) : 1;
  let best: { way: SummonWay; count: number; one: Called } | undefined;
  let most = 0;
  for (const way of waysAt(asked, own, cast.level)) {
    if (way.outdoors && !battle.ground.outdoors) continue;
    const called: CalledUp | undefined = asked.block
      ? {
          id: asked.block,
          block: {
            level: cast.level,
            bonus: cast.bonus,
            dc: cast.dc,
            plus: cast.plus,
            prof: proficiencyOf(caster.creature.cr),
            ...(asked.form ? { form: asked.form } : {}),
          },
        }
      : undefined;
    const picked = asked.byDie && draw && way.ids?.[rollDie(way.ids.length, draw) - 1];
    const creature = called
      ? bestiary.of(called)
      : picked
        ? bestiary.of({ id: picked })
        : strongest(
            way.ids
              ? way.ids.flatMap((id) => bestiary.of({ id }) ?? [])
              : bestiary.all.filter((one) => mayCome(asked, one, way.cr ?? 0))
          );
    if (!creature) continue;
    const count = way.count * many;
    const might = mightOf(creature) * count;
    if (might <= most) continue;
    most = might;
    const { type, countsAs, made: remade } = asked;
    const plain: CalledUp = {
      id: creature.id,
      ...(type ? { type } : {}),
      ...(countsAs ? { countsAs } : {}),
      ...(remade ? { made: remade } : {}),
    };
    const made = called ? creature : (bestiary.of(plain) ?? creature);
    best = { way, count, one: { called: called ?? plain, creature: made } };
  }
  if (!best) return [];
  const { way, count, one } = best;
  const came = draw && way.dice ? rollDice(way.dice, draw).total : count;
  return Array.from({ length: timesPaidFor(battle, cast.spell, 'corpse', came) }, () => one);
}

/** The cells taken up about somebody who calls creatures up, its own among them, which none of those comes on. */
export function takenAbout(battle: Battle, caster: Fighter): Set<number> {
  const about = [caster, asItStands(caster), ...othersAbout(battle, caster)];
  return new Set(about.flatMap((one) => footprintOf(battle.ground.grid, one)));
}

/** Whether a creature has room at a place none of some cells taken up lies in, with a clear line to it from a caster. */
export function fitsAt(
  { ground }: Battle,
  caster: Fighter,
  creature: Creature,
  spot: Footing,
  taken: ReadonlySet<number>
): boolean {
  if (!hasRoom(ground, spot, (creature.speed.fly ?? 0) > 0)) return false;
  return (
    hasLine(ground, caster, spot, { spell: true }) && !footprintOf(ground.grid, spot).some((cell) => taken.has(cell))
  );
}

/** The cells a creature may be put at about a cell, the nearest first, of those that are said to do for it. */
function* placesNear(
  battle: Battle,
  caster: Fighter,
  creature: Creature,
  at: number,
  taken: ReadonlySet<number>,
  isOne: (spot: Footing) => boolean
): Generator<number, void> {
  const { cols, rows } = battle.ground.grid;
  const span = CELLS_OF_SIZE[sizeMet(creature)];
  const col = at % cols;
  const row = Math.floor(at / cols);
  for (let ring = 0; ring <= PLACE_RINGS; ring++) {
    for (let down = -ring; down <= ring; down++) {
      for (let across = -ring; across <= ring; across++) {
        if (Math.max(Math.abs(down), Math.abs(across)) !== ring) continue;
        const x = col + across;
        const y = row + down;
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        const spot = { at: y * cols + x, span };
        if (fitsAt(battle, caster, creature, spot, taken) && isOne(spot)) yield spot.at;
      }
    }
  }
}

/**
 * A mark nobody of a fight goes by yet, for one who comes into it: letters the dice draw, the last of them
 * counted up where somebody goes by those already, as the dice may well draw the same again.
 */
export function freshMark(battle: Battle, draw: Draw): string {
  const drawn = Array.from(
    { length: MARK_LENGTH },
    () => MARK_LETTERS[Math.min(MARK_LETTERS.length - 1, Math.floor(draw() * MARK_LETTERS.length))]
  ).join('');
  const taken = new Set([...battle.fighters, ...(battle.about ?? [])].map(({ id }) => id));
  for (let nth = 0; ; nth++) {
    const mark = nth < 1 ? drawn : `${drawn.slice(0, Math.max(0, MARK_LENGTH - `${nth}`.length))}${nth}`;
    if (!taken.has(mark)) return mark;
  }
}

/**
 * The room there is for those called up about a cell, or about a cell for each of them, of the places said to do for them:
 * how many of them find a place. One there is none for there comes about whoever calls them.
 */
export function roomFor(
  battle: Battle,
  caster: Fighter,
  called: readonly Called[],
  at: number | readonly number[],
  isOne: (spot: Footing) => boolean = () => true
): number[] {
  const taken = takenAbout(battle, caster);
  const cells: number[] = [];
  for (const [nth, { creature }] of called.entries()) {
    const about = typeof at === 'number' ? at : at[nth];
    if (about === undefined) break;
    const [near] = placesNear(battle, caster, creature, about, taken, isOne);
    const cell = near ?? [...placesNear(battle, caster, creature, caster.at, taken, isOne)][0];
    if (cell === undefined) break;
    cells.push(cell);
    const span = CELLS_OF_SIZE[sizeMet(creature)];
    for (const one of footprintOf(battle.ground.grid, { at: cell, span })) taken.add(one);
  }
  return cells;
}

/** Puts one who was not there into a fight at a cell, on somebody's side, and tells of it. */
export function bringIn(
  battle: Battle,
  by: Pick<Fighter, 'id' | 'side'>,
  { creature, called }: Called,
  { at, initiative, spell }: { at: number; initiative: number; spell: string },
  draw: Draw
): { fighter: Fighter; beat: Extract<Beat, { is: 'summon' }> } {
  const { id: who, side } = by;
  const mark = freshMark(battle, draw);
  const fighter = fighterFrom(mark, side, creature, at, CELLS_OF_SIZE[sizeMet(creature)], initiative);
  battle.fighters.push(fighter);
  return { fighter, beat: { is: 'summon', who, as: mark, called, name: creature.name, at, spell, initiative } };
}

/** When one acts that takes its turns right after somebody's. */
export function rightAfter({ initiative }: Fighter): number {
  return Math.round((initiative - AFTER_CASTER) * 1000) / 1000;
}

/**
 * Calls up what a spell calls, about the cell it is aimed at or each at one of some `points`, those left over about these,
 * or some rounds later about its caster where it has them come then (see `SummonAsked.comesIn`): each comes into the
 * fight on its caster's side where there is room for it and the spell has it appear (see `mayAppearAt`), bound to the
 * spell, and goes once that ends. Those that act right after their caster do; the rest roll for when they act, all of
 * them as one.
 */
export function callUp(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  at: number,
  draw: Draw,
  target?: Fighter,
  points: readonly number[] = [at]
): Beat[] {
  const { spell } = cast;
  if (spell.summon?.copies) return target ? makeCopy(battle, caster, spell, target, at, draw) : [];
  const called = investedBy(battle, caster, spell, calledBy(battle, caster, cast, draw));
  const asked = spell.summon;
  if (!asked || called.length === 0) return [];
  if (asked.paid !== undefined && !payThem(battle, caster, asked.paid)) {
    return [{ is: 'works', who: caster.id, name: spell.id, wrought: { is: 'unpaid', gold: asked.paid } }];
  }
  if (asked.objects) return animate(battle, caster, cast, points, draw);
  if (asked.alone) return comeInPlace(battle, caster, spell, called, points[0], draw);
  const each = called.map((_, nth) => points[nth % points.length]);
  if (asked.outOf) return comeUp(battle, caster, spell, called, points, draw);
  if (!asked.comesIn) return comeUp(battle, caster, spell, called, each, draw);
  const rounds = rollDice(asked.comesIn, draw).total;
  const [{ called: one, creature }] = called;
  const count = called.length;
  caster.coming = [...(caster.coming ?? []), { spell: spell.id, called: one, count, left: rounds }];
  const { id, name } = creature;
  return [{ is: 'coming', who: caster.id, spell: spell.id, creature: id, name, count, rounds }];
}

/** Pays those a caster has asked for help what they want for it out of the purse, and answers whether there was enough. */
function payThem(battle: Battle, caster: Fighter, gold: number): boolean {
  if (battle.purse === undefined || homeOf(caster) !== 'party') return true;
  if (battle.purse < gold) return false;
  battle.purse -= gold;
  return true;
}

/** Those called up as their caller chooses to have them go about, where it invests them with some of its might. */
function investedBy(battle: Battle, caster: Fighter, { id }: Spell, all: Called[]): Called[] {
  return all.map((one) => {
    const { made } = one.called;
    if (made?.dc === undefined) return one;
    const plain = battle.bestiary?.of({ ...one.called, made: undefined }) ?? one.creature;
    const called = { ...one.called, made: { ...made, moves: movesChosen(battle, caster, id, plain) } };
    return { called, creature: battle.bestiary?.of(called) ?? one.creature };
  });
}

/** Makes a copy of somebody as that one stands, which comes beside its caster in place of any that one made before. */
function makeCopy(battle: Battle, caster: Fighter, spell: Spell, target: Fighter, at: number, draw: Draw): Beat[] {
  const creature = copyOf(target.creature, battle.edition);
  const called = { called: { id: creature.id, copy: creature, of: target.id }, creature };
  const beats = comeInPlace(battle, caster, spell, [called], at, draw);
  const made = battle.fighters.find((one) => beats.some((beat) => beat.is === 'summon' && beat.as === one.id));
  if (made) beAsOriginal(made, target, battle.edition);
  return beats;
}

/** Has those a fighter called that are still on their way come as many of its turns after as they take to. */
export function comeAlong(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  if (!fighter.coming) return [];
  const coming = fighter.coming.map((one) => ({ ...one, left: one.left - 1 }));
  const later = coming.filter(({ left }) => left > 0);
  fighter.coming = later.length > 0 ? later : undefined;
  return coming.filter(({ left }) => left <= 0).flatMap((due) => comeDueNow(battle, fighter, due, draw));
}

function comeDueNow(battle: Battle, fighter: Fighter, { spell: id, called, count }: Coming, draw: Draw): Beat[] {
  const spell = battle.spellOf(id);
  const creature = battle.bestiary?.of(called);
  if (!spell || !creature) return [];
  const all = Array.from({ length: count }, () => ({ called, creature }));
  return comeUp(battle, fighter, spell, all, fighter.at, draw);
}

/**
 * Brings one called up by a spell that calls no more than one at a time into a fight: one it called before turns into it
 * where that stands, and acts when that did, or goes as it comes (see `SummonAsked.alone`).
 */
function comeInPlace(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  called: readonly Called[],
  at: number,
  draw: Draw
): Beat[] {
  const before = calledStill(battle, caster, spell.id);
  const [was] = spell.summon?.alone === 'turns' ? before : [];
  const over = before.flatMap((one) => vanish(one));
  if (caster.pocketed?.spell === spell.id) caster.pocketed = undefined;
  return [...over, ...comeUp(battle, caster, spell, called, was?.at ?? at, draw, was?.initiative)];
}

/**
 * Some called up as each comes out of what it rises out of, no more of them than there is of that: the creature the spell
 * has rise out of bones or out of a body, where it tells them apart (see `SummonAsked.rises`).
 */
function risenFrom(
  { bestiary }: Battle,
  { rises }: SummonAsked,
  called: readonly Called[],
  from: readonly Rising[]
): Called[] {
  return called.slice(0, from.length).map((one, nth) => {
    const { of } = from[nth];
    const id = of && of !== 'itself' ? rises?.[of] : undefined;
    const as = id && { ...one.called, id, ...knownInLife(from[nth]) };
    const creature = as && bestiary?.of(as);
    return creature ? { called: as, creature } : one;
  });
}

/**
 * Brings some called up by a spell into a fight, as many of them as there is room for, each bound to it. They roll for
 * when they act, but for those that act right after their caster and one that takes the place of another. Those that do
 * nothing but what they are commanded are told to fight for it at once, where it has the time for that.
 */
export function comeUp(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  called: readonly Called[],
  at: number | readonly number[],
  draw: Draw,
  when?: number
): Beat[] {
  const { summon: asked } = spell;
  if (!asked) return [];
  const from = risingAt(battle, caster, spell, typeof at === 'number' ? [at] : at);
  const those = from ? risenFrom(battle, asked, called, from) : called;
  const trees = asked.outOf === 'trees' ? (from ?? []).slice(0, those.length) : [];
  const before = battle.ground;
  battle.ground = groundWithoutTrees(before, trees);
  const isOne = when === undefined ? mayAppearAt(battle, caster, spell) : undefined;
  const cells = roomFor(battle, caster, those, from?.map((one) => one.at) ?? at, isOne);
  battle.ground = groundWithoutTrees(before, trees.slice(0, cells.length));
  const turns = asked.lasts ?? (spell.lasts || undefined);
  const own = (): number =>
    asked.after ? rightAfter(caster) : rollDie(20, draw) + (called[0]?.creature.initiative ?? 0);
  const initiative = when ?? own();
  const beats: Beat[] = [];
  for (const [index, cell] of cells.entries()) {
    const at = { at: cell, initiative, spell: spell.id };
    const { fighter, beat } = bringIn(battle, caster, those[index], at, draw);
    const bound: EffectOn = {
      name: spell.id,
      from: caster.id,
      binds: true,
      ...(spell.concentration ? { held: true } : {}),
      ...(turns === undefined ? {} : { turns }),
      ...(asked.turnsOn ? { turnsOn: true } : {}),
      ...(asked.loosens ? { loosens: true } : {}),
      ...(asked.commands ? { heeds: asked.commands } : {}),
      ...(asked.tied ? { tied: asked.tied } : {}),
      ...(asked.fades ? { fades: asked.fades } : {}),
      ...(asked.tied?.up ? { whileUp: true } : {}),
      ...(spell.outlasts ? { outlasts: true } : {}),
    };
    fighter.called = those[index].called;
    fighter.calledBy = caster.id;
    fighter.effects.push(bound);
    if (asked.idle) fighter.idle = true;
    if (asked.familiar) fighter.familiar = true;
    if (asked.tame) fighter.tame = true;
    if (asked.after) fighter.follows = true;
    const rises = riseOut(battle, from?.[index], asked);
    const told = trees[index] ? goAsTree(battle.ground, fighter, trees[index], beat) : beat;
    beats.push(rises ? { ...told, rises } : told);
    if (asked.commands && battle.leisure) beats.push(...command(fighter, { does: 'fight' }));
  }
  if (asked.hostile) beats.push(...comeAgainst(battle, caster, spell.id));
  if (asked.unruly !== undefined) beats.push(...provesUnruly(battle, caster, spell.id, asked.unruly, draw));
  if (beats.length < 1 || !asked.sharesResistance) return beats;
  const by = { name: spell.id, by: caster.id, turns, held: spell.concentration === true };
  return [...beats, ...shareResistance(battle, caster, called[0].creature, by, draw)];
}

/** Has those a spell has just called up come against whoever called them, under nobody. */
function comeAgainst(battle: Battle, caster: Fighter, spell: string): Beat[] {
  return calledStill(battle, caster, spell).flatMap((one) => {
    one.effects = one.effects.map((each) => (each.binds && each.name === spell ? { ...each, from: one.id } : each));
    return turnAgainst(one);
  });
}

/** Has one just called up heed nobody, so many times in a hundred (see `SummonAsked.unruly`). */
function provesUnruly(battle: Battle, caster: Fighter, spell: string, chance: number, draw: Draw): Beat[] {
  if (rollDie(100, draw) > chance) return [];
  return calledStill(battle, caster, spell).map((one): Beat => {
    one.effects.push({ name: spell, from: caster.id, boon: { unruly: true } });
    return { is: 'unruly', who: one.id };
  });
}

/** Has those who came for no longer than till their caller finishes a long rest go, as somebody has finished one. */
export function sendOffAtRest(battle: Battle, rested: readonly Fighter[]): Beat[] {
  const goesAtRest = (effects: readonly EffectOn[]): boolean => effects.some(({ binds, tied }) => binds && tied?.rest);
  const isOver = ({ calledBy, effects }: Fighter): boolean =>
    rested.some(({ id }) => id === calledBy) && goesAtRest(effects);
  for (const one of rested) if (one.pocketed && goesAtRest(one.pocketed.effects)) one.pocketed = undefined;
  return battle.fighters.filter(isOver).flatMap((one) => vanish(one));
}

/** Has those who came for no longer than till the sun rises go, as it has. */
export function sendOffAtDawn(battle: Battle): Beat[] {
  const isOver = ({ effects }: Fighter): boolean => effects.some(({ binds, tied }) => binds && tied?.dawn);
  return battle.fighters.filter(isOver).flatMap((one) => vanish(one));
}

/** Whether somebody has called up what still stands by a spell, or is on its way, which it does not cast again meanwhile. */
export function hasCalled(battle: Battle, caster: Fighter, spell: string): boolean {
  return calledStill(battle, caster, spell).length > 0 || caster.coming?.some((one) => one.spell === spell) === true;
}
