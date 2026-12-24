import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { FightAskService } from '@axe/application/adventure/fight-ask.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import { fissureLines } from '@axe/domain/rules5e/fissure-lines';
import { cellCenterOf, type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { areaLayers } from '@axe/features/dungeon-run/area-marks';
import {
  type AskLine,
  type AskPlace,
  firstEachWay,
  lineAt,
  placesOf,
} from '@axe/features/dungeon-run/ask-band/ask-places';
import { isOnTable, SLOP_PX } from '@axe/features/dungeon-run/table-press';
import { levelsOn, POINTED_LIFT } from '@axe/features/dungeon-run/way-marks';
import { type FloorFill, type FloorMarkLayer, type FloorStroke, layFloorMarks } from '@axe/ui/tabletop/floor-marks';

const PLACE_FILL: FloorFill = { colour: 'rgb(118, 232, 142)', opacity: 0.18 };
const PLACE_EDGE: FloorStroke = { colour: 'rgba(118, 232, 142, 0.9)', widthPx: 3, round: true };
const CHOSEN_FILL: FloorFill = { colour: 'rgb(118, 232, 142)', opacity: 0.5 };
const WALL_FILL: FloorFill = { colour: 'rgb(255, 209, 102)', opacity: 0.4 };
const WALL_EDGE: FloorStroke = { colour: 'rgba(255, 226, 150, 0.95)', widthPx: 4, round: true };
/** How large the number of a place is written on it, as a share of a cell. */
const NUMBER_SIZE = 0.44;

/** The cells some lines across the board end on, at either end. */
function endsOf(lines: readonly AskLine[]): number[] {
  return [...new Set(lines.flatMap(({ cells }) => [...cells.slice(0, 2), ...cells.slice(-2)]))];
}

/** The number a place is told of in words by, written on a cell of it. */
function numberOn(grid: CellGrid, cell: number, nth: number, levels: (cell: number) => number): FloorMarkLayer {
  return {
    heightPx: levels(cell) + POINTED_LIFT,
    marks: [
      {
        kind: 'text',
        ...cellCenterOf(grid, cell),
        text: `${nth}`,
        sizePx: grid.sizePx * NUMBER_SIZE,
        colour: '#ffffff',
        outline: 'rgba(10, 30, 16, 0.9)',
        outlinePx: 4,
      },
    ],
  };
}

/**
 * The places on the board somebody is asked to pick one of, as where they get out to of a wall that has shut them in:
 * laid out on the floor beside what they are about, those the band tells of in words by the same numbers, and picked by
 * a press on them. A mouse picks at one press, and a finger, which has pointed at nothing before, at the second; a line
 * across the board either picks at the second, the first showing the one that ends the nearest to it.
 */
@Injectable()
export class AskPlacesService {
  private readonly asks = inject(FightAskService);
  private readonly pick = inject(TablePickService);

  /** Whether the ask is put to this reader, for the places of it to be laid out. */
  private readonly isPut = signal(false);
  /** The place a finger pressed once. */
  private readonly chosen = signal<string | null>(null);
  private down: { readonly x: number; readonly y: number; readonly on: EventTarget | null } | null = null;

  /** Every place there is to pick now, the nearest first; none where what is asked is not of places. */
  readonly places = computed<readonly AskPlace[]>(() => {
    const now = this.asks.now();
    const one = now?.board.cast.find(({ mark }) => mark === now.ask.asked.who);
    if (!now || !one) return [];
    const { about, options } = now.ask.asked;
    const from = { at: about.from ?? one.fighter.at, span: one.fighter.span };
    return placesOf(now.board.grid, from, options, this.spanOf(one.fighter));
  });
  /** The lines across the board there are to pick now, as a quake may split it; none where it is not about those. */
  readonly lines = computed<readonly AskLine[]>(() => {
    const now = this.asks.now();
    const ids = new Set(this.places().flatMap(({ id, runs }) => (runs ? [id] : [])));
    if (!now || ids.size < 1) return [];
    const { battle } = now.board;
    const { who, about } = now.ask.asked;
    const caster = battle.fighters.find(({ id }) => id === who);
    const standing = battle.standing.find((one) => one.from === who && battle.spellOf(one.spell)?.name === about.name);
    return caster && standing ? fissureLines(battle, standing, caster).filter(({ id }) => ids.has(id)) : [];
  });
  /** Those of them told of in words: the nearest each way. */
  readonly told = computed(() => firstEachWay(this.places()));

  private readonly marks = computed<readonly FloorMarkLayer[]>(() => {
    const now = this.asks.now();
    const places = this.places();
    if (!this.isPut() || !now || places.length < 1) return [];
    const { grid, table, cast } = now.board;
    const one = cast.find(({ mark }) => mark === now.ask.asked.who)!;
    const levels = levelsOn(table.terrains, grid, one.piece.posZ);
    const spaceOf = (cell: number): number[] => footprintOf(grid, { at: cell, span: this.spanOf(one.fighter) });
    const chosen = places.find(({ id }) => id === this.chosen());
    const lines = this.lines();
    const cellsOf = (id: string | undefined): readonly number[] => lines.find((one) => one.id === id)?.cells ?? [];
    if (lines.length > 0)
      return [
        ...areaLayers(grid, now.ask.asked.about.cells ?? [], levels, POINTED_LIFT, WALL_EDGE, WALL_FILL),
        ...areaLayers(grid, endsOf(lines), levels, POINTED_LIFT, PLACE_EDGE, PLACE_FILL),
        ...this.told().flatMap(({ id }, nth) => [
          ...areaLayers(grid, cellsOf(id), levels, POINTED_LIFT, PLACE_EDGE, PLACE_FILL),
          numberOn(grid, cellsOf(id)[Math.floor(cellsOf(id).length / 2)], nth + 1, levels),
        ]),
        ...areaLayers(grid, cellsOf(chosen?.id), levels, POINTED_LIFT, PLACE_EDGE, CHOSEN_FILL),
      ];
    return [
      ...areaLayers(grid, now.ask.asked.about.cells ?? [], levels, POINTED_LIFT, WALL_EDGE, WALL_FILL),
      ...areaLayers(
        grid,
        [...new Set(places.flatMap(({ cell }) => spaceOf(cell)))],
        levels,
        POINTED_LIFT,
        PLACE_EDGE,
        PLACE_FILL
      ),
      ...(chosen ? areaLayers(grid, spaceOf(chosen.cell), levels, POINTED_LIFT, PLACE_EDGE, CHOSEN_FILL) : []),
      ...this.told().map(({ cell }, nth) => numberOn(grid, cell, nth + 1, levels)),
    ];
  });

  constructor() {
    layFloorMarks('ask-places', this.marks);
    const listeners: readonly [string, (event: never) => void][] = [
      ['pointerdown', this.onPointerDown],
      ['pointerup', this.onPointerUp],
      ['click', this.onClick],
    ];
    for (const [type, listener] of listeners) document.addEventListener(type, listener as EventListener, true);
    inject(DestroyRef).onDestroy(() => {
      for (const [type, listener] of listeners) document.removeEventListener(type, listener as EventListener, true);
    });
  }

  /** Lays the places out, or takes them up, as the ask is put to this reader or no longer is. */
  put(isPut: boolean): void {
    this.isPut.set(isPut);
    this.chosen.set(null);
  }

  private readonly onPointerDown = ({ clientX, clientY, target }: PointerEvent): void => {
    this.down = { x: clientX, y: clientY, on: target };
  };

  private readonly onPointerUp = ({ clientX, clientY }: PointerEvent): void => {
    if (this.down && Math.hypot(clientX - this.down.x, clientY - this.down.y) > SLOP_PX) this.down = null;
  };

  private readonly onClick = (event: MouseEvent): void => {
    const { down } = this;
    this.down = null;
    if (!down || event.detail < 1 || !this.isPut() || this.asks.isSent()) return;
    const place = isOnTable(this.pick, down.on, down.x, down.y) ? this.placeAt(down.x, down.y) : null;
    if (!place) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const isFinger = (event as PointerEvent).pointerType === 'touch';
    if ((isFinger || place.runs) && this.chosen() !== place.id) this.chosen.set(place.id);
    else this.asks.answer(place.id);
  };

  /** How many cells across what goes to the place picked is: what is asked about says so, or it is the asked one. */
  private spanOf({ span }: { readonly span: number }): number {
    return this.asks.now()?.ask.asked.about.span ?? span;
  }

  /**
   * The place a point of the page is on: the one of that very cell, or the nearest whose space takes it in; of lines
   * the one over it that ends the nearest to it.
   */
  private placeAt(clientX: number, clientY: number): AskPlace | null {
    const now = this.asks.now();
    const one = now?.board.cast.find(({ mark }) => mark === now.ask.asked.who);
    if (!now || !one) return null;
    const { grid } = now.board;
    const { x, y } = this.pick.landingAt(clientX, clientY);
    const at = cellIndexAt(grid, x, y);
    const span = this.spanOf(one.fighter);
    const lines = this.lines();
    if (lines.length > 0) {
      const line = lineAt(grid, lines, at, { x, y });
      return this.places().find(({ id }) => id === line?.id) ?? null;
    }
    return (
      this.places().find(({ cell }) => cell === at) ??
      this.places().find(({ cell }) => footprintOf(grid, { at: cell, span }).includes(at)) ??
      null
    );
  }
}
