import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { type BoardRules, cellOf, creatureOfPiece } from '@axe/domain/adventure/run-board';
import {
  type FighterKept,
  readFightersKept,
  readMarks,
  readRunBands,
  readRunFight,
} from '@axe/domain/adventure/run-records';
import { modelNameOf, spaceOfTerrain } from '@axe/domain/adventure/table-ground';
import { GRAVEYARD_LOCATION } from '@axe/domain/character/character-control';
import type { GameCharacter } from '@axe/domain/character/game-character';
import type { Carcass } from '@axe/domain/rules5e/drawing-venom';
import { isInRepose } from '@axe/domain/rules5e/raising';
import { leftOf, type Remains } from '@axe/domain/rules5e/remains';
import { asRulesEdition, CELLS_OF_SIZE } from '@axe/domain/rules5e/rules-data';
import { bestiaryOf } from '@axe/domain/rules5e/summon-blocks';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { isOffTheFloor } from '@axe/domain/tabletop/table-surface';
import type { Terrain } from '@axe/domain/tabletop/terrain';

/** Whether what was kept of one brought down has it lie where it fell, whole enough for the dead to be made of it. */
function hasBody({ dead, dust, gone, risen, effects = [] }: FighterKept): boolean {
  return dead === true && !dust && !gone && risen !== 'body' && !isInRepose({ effects });
}

/**
 * What is left on the floor of an adventure of those who were brought down there and whose pieces were put away, where
 * each fell: the foes, and the dead the party made rise. When one died is told of those of the fight going on alone, the
 * rounds of any other being counted no more.
 */
export function remainsOf(
  run: DungeonRun,
  pieces: readonly GameCharacter[],
  grid: CellGrid,
  rules: BoardRules
): Remains[] {
  const named = piecesByKey(pieces);
  const kept = readFightersKept(run.fighters);
  const fought = readRunFight(run.fight)?.bands ?? [];
  const bestiary = bestiaryOf(rules.monsters ?? [], asRulesEdition(run.edition));
  const leavings = (mark: string, isNow: boolean): Remains[] => {
    const piece = named.get(mark);
    const was = kept[mark];
    if (!piece || !was || piece.location.name !== GRAVEYARD_LOCATION || !hasBody(was)) return [];
    const creature = was.called ? bestiary.of(was.called) : creatureOfPiece(piece, rules);
    const { diedOn, risen, waking } = was;
    const left = creature && leftOf(creature, waking);
    const at = cellOf(piece, grid);
    if (!left || at < 0) return [];
    return [
      {
        id: mark,
        at,
        span: CELLS_OF_SIZE[creature.size],
        ...left,
        ...(isNow && diedOn !== undefined ? { diedOn } : {}),
        ...(risen === 'spirit' ? { spiritless: true } : {}),
        ...(waking ? { waking } : {}),
      },
    ];
  };
  return [
    ...readRunBands(run.bands).flatMap(({ id, pieces: those }) =>
      those.flatMap((mark) => leavings(mark, fought.includes(id)))
    ),
    ...readMarks(run.allies).flatMap((mark) => leavings(mark, false)),
  ];
}

/** The foes that lie dead and whose pieces were put away, for what there is of their own to be taken from them. */
export function carcassesOf(run: DungeonRun, pieces: readonly GameCharacter[], rules: BoardRules): Carcass[] {
  const named = piecesByKey(pieces);
  const kept = readFightersKept(run.fighters);
  const bestiary = bestiaryOf(rules.monsters ?? [], asRulesEdition(run.edition));
  return readRunBands(run.bands)
    .flatMap(({ pieces: those }) => those)
    .flatMap((id): Carcass[] => {
      const piece = named.get(id);
      const was = kept[id];
      if (!piece || !was || piece.location.name !== GRAVEYARD_LOCATION || !hasBody(was)) return [];
      const creature = was.called ? bestiary.of(was.called) : creatureOfPiece(piece, rules);
      const { venomDrawn } = was;
      return creature ? [{ id, creature, ...(venomDrawn ? { venomDrawn } : {}) }] : [];
    });
}

/** Writes down which of the dead who were put away have no poison left in them, or none for whoever tried in vain. */
export function keepCarcasses(run: DungeonRun, carcasses: readonly Carcass[] = []): void {
  const drawn = carcasses.filter(({ venomDrawn }) => venomDrawn !== undefined);
  if (drawn.length < 1) return;
  const kept = readFightersKept(run.fighters);
  for (const { id, venomDrawn } of drawn) if (kept[id]) kept[id] = { ...kept[id], venomDrawn };
  run.fighters = JSON.stringify(kept);
}

/** The heaps of bones and the skeletons that lie on a table, each as the bones of one of the folk. */
export function bonesOfTable(grid: CellGrid, terrains: readonly Terrain[]): Remains[] {
  return terrains.flatMap((terrain): Remains[] => {
    if (isOffTheFloor(terrain) || !/^prop_(boneHeap|skeleton)$/.test(modelNameOf(terrain))) return [];
    const space = spaceOfTerrain(grid, terrain);
    return space ? [{ id: terrain.identifier, ...space, of: 'bones' }] : [];
  });
}

/** Writes down how long it is yet till those of the dead who were put away rise by themselves (see `Remains.waking`). */
export function keepWakings(run: DungeonRun, remains: readonly Remains[] = []): void {
  const kept = readFightersKept(run.fighters);
  let isChanged = false;
  for (const { id, waking } of remains) {
    const was = kept[id];
    if (!waking || !was?.waking || was.waking.after === waking.after) continue;
    kept[id] = { ...was, waking };
    isChanged = true;
  }
  if (isChanged) run.fighters = JSON.stringify(kept);
}
