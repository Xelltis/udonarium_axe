import type { RulesShelf } from '@axe/application/adventure/rules-library.service';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { equippedOf, type RunCast } from '@axe/domain/adventure/run-board';
import { type LootAsked, lootOf } from '@axe/domain/adventure/run-loot';
import { type Loot, readRunPouch } from '@axe/domain/adventure/run-pouch';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import { type SurpriseAsked, surpriseIn } from '@axe/domain/adventure/run-surprise';
import { isOpenable, type OpenedKind, readRunThings, type RunThing } from '@axe/domain/adventure/run-things';
import { doorCellsOfTable } from '@axe/domain/adventure/table-ground';
import type { Land } from '@axe/domain/rules5e/battle-ground';
import type { FloorFacts, FloorThing } from '@axe/domain/rules5e/floor-facts';
import { trueName } from '@axe/domain/rules5e/item-names';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import type { Terrain } from '@axe/domain/tabletop/terrain';

/** What of an adventure tells what a thing on its floor holds. */
export interface Holder {
  readonly run: DungeonRun;
  readonly cast: readonly RunCast[];
  readonly shelf: RulesShelf;
}

type Opened = RunThing & { readonly kind: OpenedKind };

/** What there is in a thing as things stand, the same till it is opened (see `lootOf`). */
export function holdingOf({ run, cast, shelf }: Holder, thing: Opened): Loot {
  const pouch = readRunPouch(run.pouch);
  return lootOf({
    thing,
    floor: run.floor,
    seed: Number(run.seed) || 0,
    treasure: readRunOptions(run.options).treasure,
    edition: shelf.edition,
    party: equippedOf(cast),
    spells: shelf.spells,
    had: [...Object.keys(pouch.items), ...Object.values(pouch.worn).flat()].map(trueName),
  } satisfies LootAsked);
}

/** What tells what waits in a thing for whoever opens it (see `surpriseIn`). */
export function surpriseAsked({ run, cast, shelf: { edition } }: Holder, thing: Opened): SurpriseAsked {
  const levels = cast.flatMap(({ band, ally, fighter: { creature } }) => (band || ally ? [] : [creature.cr]));
  const { traps } = readRunOptions(run.options);
  return { thing, floor: run.floor, seed: Number(run.seed) || 0, traps, edition, levels };
}

/** What a spell may tell of what stands on the floor of an adventure, worked out once as it is first asked for. */
export function floorFactsOf(
  holder: Holder,
  grid: CellGrid,
  terrains: readonly Terrain[],
  { land, isKnown }: { readonly land?: Land } & Pick<FloorFacts, 'isKnown'>
): FloorFacts {
  let things: readonly FloorThing[] | undefined;
  return {
    things: () => (things ??= thingsHeld(holder, grid)),
    doors: doorCellsOfTable(grid, terrains),
    natural: land !== undefined,
    isKnown,
  };
}

function thingsHeld(holder: Holder, { cols }: CellGrid): FloorThing[] {
  return readRunThings(holder.run.things)
    .filter(({ done }) => !done)
    .map((thing): FloorThing => {
      const { id, kind, x, y, w, h, foul } = thing;
      const cells = Array.from({ length: w * h }, (_, at) => (y + Math.floor(at / w)) * cols + x + (at % w));
      const place = { id, kind, cells };
      if (!isOpenable(thing)) {
        const isHallowed = kind === 'holyFountain' || kind === 'shrine';
        if (isHallowed) return { ...place, magic: 'itself', hallowed: true, ...(foul ? { foul } : {}) };
        return kind === 'lever' ? { ...place, handy: true } : place;
      }
      return shut(holder, thing, place);
    });
}

/**
 * A thing nobody has opened yet. What is in it takes far longer to tell than that it is there, and hardly anybody who
 * looks over the things of a floor asks, so each of the two is worked out as it is first asked for.
 */
function shut(holder: Holder, thing: Opened, place: Pick<FloorThing, 'id' | 'kind' | 'cells'>): FloorThing {
  let held: Loot | undefined;
  let isNeedled: boolean | undefined;
  const holding = (): Loot => (held ??= holdingOf(holder, thing));
  return {
    ...place,
    handy: true,
    get magic(): 'within' | undefined {
      return holding().items.length > 0 ? 'within' : undefined;
    },
    get riches(): true | undefined {
      const { gold, items } = holding();
      return gold > 0 || items.length > 0 ? true : undefined;
    },
    get needle(): true | undefined {
      isNeedled ??= surpriseIn(surpriseAsked(holder, thing)) === 'needle';
      return isNeedled ? true : undefined;
    },
  };
}
