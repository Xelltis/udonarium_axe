import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { ownCreatureOf } from '@axe/domain/adventure/own-hero';
import { type RulesField, rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { type BookKey, readRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunPouch, type RunPouch, wornBy, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import {
  type FighterKept,
  readFightersKept,
  readMarks,
  readRunBands,
  readRunFight,
  type RunBand,
  type RunFight,
} from '@axe/domain/adventure/run-records';
import { readRunSnares } from '@axe/domain/adventure/run-snares';
import type { GameCharacter } from '@axe/domain/character/game-character';
import {
  type Battle,
  type BattleSide,
  type Bestiary,
  type EffectOn,
  type Fighter,
  fighterFrom,
  freshTurn,
  groundFilledBy,
} from '@axe/domain/rules5e/battle';
import { type BattleGround, FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { FALLEN } from '@axe/domain/rules5e/harm';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { asRulesEdition, CELLS_OF_SIZE, type Creature, type Spell } from '@axe/domain/rules5e/rules-data';
import { shapedOf } from '@axe/domain/rules5e/shapes';
import { groundAfter, type Snare } from '@axe/domain/rules5e/snares';
import { bestiaryOf } from '@axe/domain/rules5e/summon-blocks';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** What the rules know that a piece does not say itself. */
export interface BoardRules {
  /** The monsters of the books, for what spells call up or turn somebody into; none where there are no books at hand. */
  readonly monsters?: readonly Creature[];
  creatureOf(key: BookKey): Creature | undefined;
  spellOf(id: string): Spell | undefined;
}

/** One of those an adventure is about: its piece, and what the rules make of it as it stands. */
export interface RunCast {
  /** The mark its piece goes by, which is also its name in a fight. */
  readonly mark: string;
  readonly piece: GameCharacter;
  /** The band it belongs to, or null for one of the party and for one a spell called up to go with it. */
  readonly band: RunBand | null;
  /** Whether a spell called it up to go with the party, of which it is no hero. */
  readonly ally: boolean;
  readonly fighter: Fighter;
}

/**
 * Everybody of an adventure who stands on its floor, the party first. One whose piece is gone, stands
 * elsewhere, or is nothing the rules know of, is left out.
 *
 * Where it stands and its hit points are read off the piece and its sheet, where anybody may have
 * changed them by hand; the rest is what was kept of it.
 */
export function castOf(
  run: DungeonRun,
  pieces: readonly GameCharacter[],
  grid: CellGrid,
  rules: BoardRules
): RunCast[] {
  const named = piecesByKey(pieces);
  const kept = readFightersKept(run.fighters);
  const pouch = readRunPouch(run.pouch);
  const bestiary = bestiaryOf(rules.monsters ?? [], asRulesEdition(run.edition));
  const cast: RunCast[] = [];
  const take = (mark: string, side: BattleSide, band: RunBand | null, ally = false): void => {
    const piece = named.get(mark);
    const was = kept[mark];
    const called = piece && was?.called ? bestiary.of(was.called) : undefined;
    const creature = called
      ? asTheSheetHasIt(piece!, called)
      : piece && creatureOfPiece(piece, rules, wornBy(pouch, mark));
    if (!piece || !creature || piece.location.name !== 'table') return;
    const at = cellOf(piece, grid);
    if (at < 0) return;
    const fighter = asItsWillIs(inItsShape(fighterOfPiece(piece, mark, side, creature, at, was), bestiary));
    cast.push({ mark, piece, band, ally, fighter });
  };
  for (const mark of readMarks(run.heroes)) take(mark, 'party', null);
  for (const mark of readMarks(run.allies)) take(mark, 'party', null, true);
  for (const band of readRunBands(run.bands)) for (const mark of band.pieces) take(mark, 'foes', band);
  return cast;
}

/** A fighter on the side it fights for: the other than its own while another's will has taken its own. */
function asItsWillIs(fighter: Fighter): Fighter {
  if (!fighter.effects.some((one) => one.sways)) return fighter;
  fighter.home = fighter.side;
  fighter.side = fighter.side === 'party' ? 'foes' : 'party';
  return fighter;
}

/** A fighter in the shape it was kept in, where it was in another than its own and the books still have that. */
function inItsShape(fighter: Fighter, bestiary: Bestiary): Fighter {
  const form = fighter.form && bestiary.of({ id: fighter.form.id });
  if (!fighter.form || !form) {
    delete fighter.form;
    fighter.effects = fighter.effects.filter((one) => !one.shapes);
    return fighter;
  }
  fighter.unshaped = fighter.creature;
  fighter.creature = shapedOf(fighter.creature, form, fighter.form.mind === true);
  fighter.span = CELLS_OF_SIZE[form.size];
  return fighter;
}

/**
 * What a piece is by the rules as its sheet stands now and with what it wears, or undefined for one they say
 * nothing of: one of the books' with the numbers changed by hand, or a character of somebody's own.
 *
 * The sheet of one of the books' is written with what it wears on it, so the numbers read off it count that
 * already. Nobody writes over the sheet of somebody's own, so what they wear is added to what that says.
 */
export function creatureOfPiece(
  piece: GameCharacter,
  rules: Pick<BoardRules, 'creatureOf'>,
  worn: readonly string[] = []
): Creature | undefined {
  const key = readRulesKey(piece.rulesKey);
  if (!key) return undefined;
  if ('own' in key) return withGear(ownCreatureOf(piece), worn, key.edition);
  const creature = rules.creatureOf(key);
  return creature && asTheSheetHasIt(piece, withGear(creature, worn, key.edition));
}

/** The cell of a grid a piece stands on by its top left corner, or -1 for one off the board. */
export function cellOf(piece: Pick<GameCharacter, 'location'>, grid: CellGrid): number {
  const { x, y } = piece.location;
  return cellIndexOf(grid, Math.round(x / grid.sizePx), Math.round(y / grid.sizePx));
}

/** The fight of an adventure as it stands, those in it in the order they act in; everybody where none is going on. */
export function battleOf(
  run: DungeonRun,
  cast: readonly RunCast[],
  ground: BattleGround,
  rules: BoardRules,
  round: number
): Battle {
  const fight = readRunFight(run.fight);
  const fighters = cast.map(({ fighter }) => fighter);
  const byMark = new Map(fighters.map((fighter) => [fighter.id, fighter]));
  const snares = readRunSnares(run.snares);
  const standing = fight ? fight.standing.map((one) => ({ ...one })) : [];
  return {
    edition: asRulesEdition(run.edition),
    ground: groundFilledBy(groundAfter(ground, snares), standing),
    fighters: fight ? fight.order.flatMap((mark) => byMark.get(mark) ?? []) : fighters,
    about: fight ? fighters.filter(({ id }) => !fight.order.includes(id)) : [],
    standing,
    snares,
    pouch: { ...readRunPouch(run.pouch).items },
    round,
    turn: fight?.who ?? '',
    spellOf: rules.spellOf,
    bestiary: bestiaryOf(rules.monsters ?? [], asRulesEdition(run.edition)),
  };
}

/**
 * Writes down what is to be kept of everybody in a fight, of what they share, and of the fight itself. Whoever
 * came into it since it was read, as one a spell called up does, is written among those in it.
 */
export function keepBattle(run: DungeonRun, battle: Battle, fight: RunFight): void {
  const came = battle.fighters.flatMap(({ id }) => (fight.order.includes(id) ? [] : [id]));
  const order = came.length > 0 ? [...fight.order, ...came] : fight.order;
  const text = JSON.stringify({ ...fight, order, standing: battle.standing } satisfies RunFight);
  keepFighters(run, battle.fighters);
  if (battle.pouch) keepPouch(run, { ...readRunPouch(run.pouch), items: battle.pouch });
  if (battle.snares) keepSnares(run, battle.snares);
  if (run.fight !== text) run.fight = text;
}

/** Writes down how the traps of a floor stand. */
export function keepSnares(run: DungeonRun, snares: readonly Snare[]): void {
  const text = snares.length > 0 ? JSON.stringify(snares) : '';
  if (run.snares !== text) run.snares = text;
}

/** Writes down what the party carries. */
export function keepPouch(run: DungeonRun, pouch: RunPouch): void {
  const text = writeRunPouch(pouch);
  if (run.pouch !== text) run.pouch = text;
}

/** Writes down what is to be kept of some of those an adventure is about. */
export function keepFighters(run: DungeonRun, fighters: readonly Fighter[]): void {
  const kept = readFightersKept(run.fighters);
  for (const fighter of fighters) kept[fighter.id] = keptOf(fighter);
  const text = JSON.stringify(kept);
  if (run.fighters !== text) run.fighters = text;
}

/** What is kept of a fighter: what its piece and its sheet do not say, and nothing that is as it began. */
export function keptOf(fighter: Fighter): FighterKept {
  const { tempHp, effects, spent, used } = fighter;
  const isFresh = Object.keys(spent).length === 3 && !spent.feet && !spent.dashed && !spent.walks;
  return {
    ...(tempHp > 0 ? { tempHp } : {}),
    ...(effects.length > 0 ? { effects } : {}),
    ...(isFresh ? {} : { spent }),
    ...(Object.keys(used).length > 0 ? { used } : {}),
    ...Object.fromEntries(
      KEPT_AS_IS.flatMap((key) => {
        const value = fighter[key];
        return value === undefined || value === false ? [] : [[key, value]];
      })
    ),
  };
}

const KEPT_AS_IS = [
  'maxHpLost',
  'reacted',
  'dodging',
  'hidden',
  'crept',
  'holding',
  'legendaryUsed',
  'saved',
  'failed',
  'steady',
  'dead',
  'hurtBy',
  'gone',
  'idle',
  'called',
  'calledBy',
  'form',
] as const satisfies readonly (keyof FighterKept)[];

/** A creature with the armour class, the initiative and the speed of its sheet, where somebody has changed them by hand. */
function asTheSheetHasIt(piece: GameCharacter, creature: Creature): Creature {
  const read = (field: RulesField, otherwise: number): number => numberOf(rulesFieldOf(piece, field)?.value, otherwise);
  const told = Math.floor(creature.speed.walk / FEET_A_CELL);
  const cells = Math.max(0, read('speed', told));
  return {
    ...creature,
    ac: read('ac', creature.ac),
    initiative: read('initiative', creature.initiative),
    speed: cells === told ? creature.speed : { ...creature.speed, walk: cells * FEET_A_CELL },
  };
}

function fighterOfPiece(
  piece: GameCharacter,
  mark: string,
  side: BattleSide,
  creature: Creature,
  at: number,
  kept: FighterKept = {}
): Fighter {
  const hp = rulesFieldOf(piece, 'hp');
  const whole = numberOf(hp?.value, creature.hp);
  const fresh = fighterFrom(mark, side, creature, at, CELLS_OF_SIZE[creature.size]);
  return asTheHandHasIt(piece, {
    ...fresh,
    ...kept,
    effects: Array.isArray(kept.effects) ? structuredClone(kept.effects) : [],
    used: { ...kept.used },
    spent: { ...freshTurn(), ...structuredClone(kept.spent ?? {}) },
    hp: Math.max(0, numberOf(hp?.currentValue, whole)),
    maxHp: whole,
    initiative: numberOf(rulesFieldOf(piece, 'order')?.value, fresh.initiative),
  });
}

/**
 * A fighter with what was kept of it brought in line with its piece, where somebody has changed that by
 * hand since: one given hit points is up and no longer dying, one without any has fallen, and one laid
 * down or stood up on the table is as it stands there.
 */
function asTheHandHasIt(piece: GameCharacter, fighter: Fighter): Fighter {
  const own = (name: string, condition: EffectOn['condition']): EffectOn => ({ name, from: fighter.id, condition });
  const isProne = piece.prone === '1';
  if (fighter.hp > 0) {
    fighter.effects = fighter.effects.filter(({ name }) => name !== FALLEN);
    for (const key of ['saved', 'failed', 'steady', 'dead'] as const) delete fighter[key];
  } else if (fighter.side === 'foes') {
    fighter.dead = true;
  } else if (!fighter.dead && !fighter.effects.some(({ name }) => name === FALLEN)) {
    fighter.effects.push(own(FALLEN, 'unconscious'));
  }
  if (!isProne) fighter.effects = fighter.effects.filter(({ condition }) => condition !== 'prone');
  else if (!fighter.effects.some(({ condition }) => condition === 'prone')) fighter.effects.push(own('prone', 'prone'));
  return fighter;
}

/** A number off a sheet, or what it stands in for where the sheet says none, an empty item being none and not nought. */
function numberOf(raw: unknown, otherwise: number): number {
  const text = `${raw ?? ''}`.trim();
  if (text === '') return otherwise;
  const value = Number(text);
  return Number.isFinite(value) ? value : otherwise;
}
