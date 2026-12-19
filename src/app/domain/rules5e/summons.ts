import type { Battle, Beat, CalledUp, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { fighterFrom, othersAbout } from '@axe/domain/rules5e/battle';
import { footprintOf, hasLine, hasRoom } from '@axe/domain/rules5e/battle-ground';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import type { Creature, CreatureAction, SummonAsked, SummonWay } from '@axe/domain/rules5e/rules-data';
import { CELLS_OF_SIZE, proficiencyOf } from '@axe/domain/rules5e/rules-data';
import { averageOf, type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';

/** How far from where it is aimed a place is looked for, in cells, for one called up. */
const PLACE_RINGS = 8;
/** How much later than its caster one acts that takes its turns right after the caster's. */
const AFTER_CASTER = 0.5;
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

function harmOf(action: CreatureAction | undefined): number {
  if (!action) return 0;
  if (action.kind === 'attack') return (action.hit?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), 0);
  if (action.kind === 'save') return (action.fail?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), 0);
  return 0;
}

/** What a creature deals in a round where all it does lands: its attack of several blows, or the hardest of its blows. */
export function harmARound({ actions = [] }: Creature): number {
  const named = (name: string): CreatureAction | undefined => actions.find((one) => one.name === name);
  const several = actions.flatMap((one) =>
    one.kind === 'multi'
      ? [
          one.steps.reduce(
            (sum, { times, of }) => sum + times * Math.max(0, ...of.map((name) => harmOf(named(name)))),
            0
          ),
        ]
      : []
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
 * creatures of the books the one that brings most, the strongest there is of each.
 */
export function calledBy(battle: Battle, caster: Fighter, cast: SpellCast): Called[] {
  const { summon: asked, level: own } = cast.spell;
  const { bestiary } = battle;
  if (!asked || !bestiary) return [];
  const many = asked.perPlus ? Math.max(1, cast.plus) : 1;
  let best: Called[] = [];
  let most = 0;
  for (const way of waysAt(asked, own, cast.level)) {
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
    const creature = called
      ? bestiary.of(called)
      : strongest(
          way.ids
            ? way.ids.flatMap((id) => bestiary.of({ id }) ?? [])
            : bestiary.all.filter(
                (one) => !one.swarm && one.cr <= (way.cr ?? 0) && (asked.kinds?.includes(one.type) ?? true)
              )
        );
    if (!creature) continue;
    const count = way.count * many;
    const might = mightOf(creature) * count;
    if (might <= most) continue;
    most = might;
    best = Array.from({ length: count }, () => ({ called: called ?? { id: creature.id }, creature }));
  }
  return best;
}

/** The cells one of a size may be put at about a cell, the nearest first, where the caster sees and nobody stands. */
function placesNear(
  battle: Battle,
  caster: Fighter,
  at: number,
  span: number,
  flies: boolean,
  taken: Set<number>
): number[] {
  const { ground } = battle;
  const { cols, rows } = ground.grid;
  const col = at % cols;
  const row = Math.floor(at / cols);
  const found: number[] = [];
  for (let ring = 0; ring <= PLACE_RINGS; ring++) {
    for (let down = -ring; down <= ring; down++) {
      for (let across = -ring; across <= ring; across++) {
        if (Math.max(Math.abs(down), Math.abs(across)) !== ring) continue;
        const x = col + across;
        const y = row + down;
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        const spot = { at: y * cols + x, span };
        if (!hasRoom(ground, spot, flies) || !hasLine(ground, caster, spot)) continue;
        if (footprintOf(ground.grid, spot).some((cell) => taken.has(cell))) continue;
        found.push(spot.at);
      }
    }
  }
  return found;
}

/**
 * A mark nobody of a fight goes by yet, for one who comes into it: letters the dice draw, the last of them
 * counted up where somebody goes by those already, as the dice may well draw the same again.
 */
function freshMark(battle: Battle, draw: Draw): string {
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

/** The room there is for those a spell calls up about a cell: how many of them find a place. */
export function roomFor(battle: Battle, caster: Fighter, called: readonly Called[], at: number): number[] {
  const taken = new Set(
    [caster, ...othersAbout(battle, caster)].flatMap((one) => footprintOf(battle.ground.grid, one))
  );
  const cells: number[] = [];
  for (const { creature } of called) {
    const span = CELLS_OF_SIZE[creature.size];
    const cell = placesNear(battle, caster, at, span, (creature.speed.fly ?? 0) > 0, taken)[0];
    if (cell === undefined) break;
    cells.push(cell);
    for (const one of footprintOf(battle.ground.grid, { at: cell, span })) taken.add(one);
  }
  return cells;
}

/**
 * Calls up what a spell calls, about the cell it is aimed at: each comes into the fight on its caster's side
 * where there is room for it, bound to the spell, and goes once that ends. Those that act right after their
 * caster do; the rest roll for when they act, all of them as one.
 */
export function callUp(battle: Battle, caster: Fighter, cast: SpellCast, at: number, draw: Draw): Beat[] {
  const { spell } = cast;
  const asked = spell.summon;
  const called = calledBy(battle, caster, cast);
  if (!asked || called.length === 0) return [];
  const cells = roomFor(battle, caster, called, at);
  const turns = asked.lasts ?? (spell.lasts || undefined);
  const rolled = asked.after ? caster.initiative - AFTER_CASTER : rollDie(20, draw) + called[0].creature.initiative;
  const beats: Beat[] = [];
  for (const [index, cell] of cells.entries()) {
    const { creature, called: as } = called[index];
    const fighter = fighterFrom(
      freshMark(battle, draw),
      caster.side,
      creature,
      cell,
      CELLS_OF_SIZE[creature.size],
      rolled
    );
    const bound: EffectOn = {
      name: spell.id,
      from: caster.id,
      binds: true,
      ...(spell.concentration ? { held: true } : {}),
      ...(turns === undefined ? {} : { turns }),
      ...(asked.turnsOn ? { turnsOn: true } : {}),
    };
    fighter.called = as;
    fighter.calledBy = caster.id;
    fighter.effects.push(bound);
    if (asked.idle) fighter.idle = true;
    battle.fighters.push(fighter);
    beats.push({
      is: 'summon',
      who: caster.id,
      as: fighter.id,
      called: as,
      name: creature.name,
      at: cell,
      spell: spell.id,
      initiative: rolled,
    });
  }
  return beats;
}

/** Whether somebody has called up what still stands by a spell, which it does not cast again meanwhile. */
export function hasCalled(battle: Battle, caster: Fighter, spell: string): boolean {
  return [...battle.fighters, ...(battle.about ?? [])].some(
    (one) =>
      !one.dead && one.calledBy === caster.id && one.effects.some((effect) => effect.binds && effect.name === spell)
  );
}
