import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readRulesKey, type RulesKey } from '@axe/domain/adventure/rules-key';
import {
  type FighterKept,
  readFightersKept,
  readMarks,
  readRunBands,
  readRunFight,
  type RunBand,
  type RunFight,
} from '@axe/domain/adventure/run-records';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { type Battle, type BattleSide, type Fighter, fighterFrom, freshTurn } from '@axe/domain/rules5e/battle';
import type { BattleGround } from '@axe/domain/rules5e/battle-ground';
import { asRulesEdition, CELLS_OF_SIZE, type Creature, type Spell } from '@axe/domain/rules5e/rules-data';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** What the rules know that a piece does not say itself. */
export interface BoardRules {
  creatureOf(key: RulesKey): Creature | undefined;
  spellOf(id: string): Spell | undefined;
}

/** One of those an adventure is about: its piece, and what the rules make of it as it stands. */
export interface RunCast {
  /** The mark its piece goes by, which is also its name in a fight. */
  readonly mark: string;
  readonly piece: GameCharacter;
  /** The band it belongs to, or null for one of the party. */
  readonly band: RunBand | null;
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
  const cast: RunCast[] = [];
  const take = (mark: string, side: BattleSide, band: RunBand | null): void => {
    const piece = named.get(mark);
    const key = piece && readRulesKey(piece.rulesKey);
    const creature = key && rules.creatureOf(key);
    if (!piece || !creature || piece.location.name !== 'table') return;
    const at = cellOf(piece, grid);
    if (at < 0) return;
    cast.push({ mark, piece, band, fighter: fighterOfPiece(piece, mark, side, creature, at, kept[mark]) });
  };
  for (const mark of readMarks(run.heroes)) take(mark, 'party', null);
  for (const band of readRunBands(run.bands)) for (const mark of band.pieces) take(mark, 'foes', band);
  return cast;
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
  return {
    edition: asRulesEdition(run.edition),
    ground,
    fighters: fight ? fight.order.flatMap((mark) => byMark.get(mark) ?? []) : fighters,
    standing: fight ? fight.standing.map((one) => ({ ...one })) : [],
    round,
    turn: fight?.who ?? '',
    spellOf: rules.spellOf,
  };
}

/** Writes down what is to be kept of everybody in a fight, and of the fight itself. */
export function keepBattle(run: DungeonRun, battle: Battle, fight: RunFight): void {
  const kept = readFightersKept(run.fighters);
  for (const fighter of battle.fighters) kept[fighter.id] = keptOf(fighter);
  const fighters = JSON.stringify(kept);
  const text = JSON.stringify({ ...fight, standing: battle.standing } satisfies RunFight);
  if (run.fighters !== fighters) run.fighters = fighters;
  if (run.fight !== text) run.fight = text;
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
  'reacted',
  'dodging',
  'hidden',
  'holding',
  'legendaryUsed',
  'saved',
  'failed',
  'steady',
  'dead',
  'hurtBy',
  'gone',
  'idle',
] as const satisfies readonly (keyof FighterKept)[];

function fighterOfPiece(
  piece: GameCharacter,
  mark: string,
  side: BattleSide,
  creature: Creature,
  at: number,
  kept: FighterKept = {}
): Fighter {
  const hp = rulesFieldOf(piece, 'hp');
  const initiative = rulesFieldOf(piece, 'initiative');
  const whole = numberOf(hp?.value, creature.hp);
  const fresh = fighterFrom(mark, side, creature, at, CELLS_OF_SIZE[creature.size]);
  return {
    ...fresh,
    ...kept,
    effects: Array.isArray(kept.effects) ? structuredClone(kept.effects) : [],
    used: { ...kept.used },
    spent: { ...freshTurn(), ...structuredClone(kept.spent ?? {}) },
    hp: Math.max(0, numberOf(hp?.currentValue, whole)),
    maxHp: whole,
    initiative: numberOf(initiative?.value, fresh.initiative),
  };
}

/** A number off a sheet, or what it stands in for where the sheet says none, an empty item being none and not nought. */
function numberOf(raw: unknown, otherwise: number): number {
  const text = `${raw ?? ''}`.trim();
  if (text === '') return otherwise;
  const value = Number(text);
  return Number.isFinite(value) ? value : otherwise;
}
