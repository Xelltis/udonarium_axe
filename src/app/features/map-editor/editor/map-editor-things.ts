import { computed, inject, Injectable, signal } from '@angular/core';
import { newId } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { cellsFilledBy, hasBack, isWall, type ThingInHand } from '@axe/domain/map-editor/thing-catalogue';
import {
  againstWall,
  copied,
  type MapSpot,
  resized,
  settled,
  thingAt,
  type ThingShape,
  type ThingStand,
  thingsWithin,
  turnedTogether,
  wholeTurn,
  withChanged,
  withTheirGroups,
} from '@axe/domain/map-editor/thing-hands';
import {
  cellsAbout,
  cellsAlong,
  DEFAULT_STREWING,
  laidInCell,
  type Laying,
  type Strewing,
  strewnInCell,
} from '@axe/domain/map-editor/thing-strew';
import { type CellGrid, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';

/** How far copies are set down from what they were copied from, in cells, for both to be seen. */
const COPY_SHIFT: MapSpot = { x: 1, y: 0.5 };

/** How far a hand has to go before it moves what it took hold of, in cells, so that a press alone moves nothing. */
const LEAST_CARRY = 0.12;
/** How far apart the turns are a thing is turned to face by hand, in degrees. */
const FACE_STEP = 15;

/** The things under way of being moved by a hand: as they stood when it took hold, and where it did. */
interface Carried {
  readonly from: MapSpot;
  readonly stood: readonly SceneThing[];
  moved: boolean;
}

/** A stroke of the hand laying things along its way, or clearing them off it. */
interface Stroke {
  readonly clears: boolean;
  /** The things of the map as they were before it. */
  readonly before: readonly SceneThing[];
  last: MapSpot;
  /** The cells it has come over, each of which is weighed once. */
  readonly passed: Set<string>;
  /** The cells something stands on, which nothing more is laid on. */
  readonly taken: Set<string>;
  changed: boolean;
}

/** How tall a thing has to be to take the cell it stands on, in cells: a rug takes none. */
const TAKES_FROM = 0.1;

/**
 * The things set down on the map one by one: which of them are picked, the one held to be set down,
 * and all that is done to them. Every deed is one step of the map's history, a drag from its start to
 * its end included.
 */
@Injectable()
export class MapEditorThings {
  private readonly state = inject(MapEditorState);

  /** What is held to be set down where the map is next pressed, or null for an empty hand. */
  readonly inHand = signal<ThingInHand | null>(null);
  /** Where what is held would be set down now, or null while it is off the board. */
  readonly inHandAt = signal<ThingStand | null>(null);
  private readonly pickedIds = signal<ReadonlySet<string>>(new Set());
  private carried: Carried | null = null;
  /** The things put out of sight while the rest of the map is worked on; they are on the table all the same. */
  readonly hidden = signal<ReadonlySet<string>>(new Set());
  /** How what is held is set down: one at a press, one to a cell along the way of the hand, or strewn about. */
  readonly laying = signal<Laying>('one');
  readonly strewing = signal<Strewing>(DEFAULT_STREWING);
  /** Where the hand is over the map with what it strews, and how far round it that reaches, in cells; null otherwise. */
  readonly reach = signal<(MapSpot & { readonly radius: number }) | null>(null);
  private stroke: Stroke | null = null;
  /** Whether what is taken off the shelf next is to take the place of the things picked. */
  readonly swapping = signal(false);

  /** The things of the map, those further on over the ones before. */
  readonly all = computed<readonly SceneThing[]>(() => {
    this.state.sceneTick();
    return this.state.current.things ?? [];
  });

  /** The things picked, in the order they lie in; one undone or taken away is picked no longer. */
  readonly picked = computed<readonly SceneThing[]>(() => {
    const ids = this.pickedIds();
    return ids.size > 0 ? this.all().filter(({ id }) => ids.has(id)) : [];
  });

  /** The things of the map that are in sight. */
  readonly seen = computed<readonly SceneThing[]>(() => {
    const hidden = this.hidden();
    return hidden.size > 0 ? this.all().filter(({ id }) => !hidden.has(id)) : this.all();
  });

  /** Puts things out of sight, or back. */
  hide(things: readonly SceneThing[], out: boolean): void {
    const hidden = new Set(this.hidden());
    for (const { id } of things)
      if (out) hidden.add(id);
      else hidden.delete(id);
    this.hidden.set(hidden);
    if (out) this.pickedIds.update((ids) => new Set([...ids].filter((id) => !hidden.has(id))));
  }

  /** The things picked that are not held where they stand, which a hand moves. */
  readonly loose = computed<readonly SceneThing[]>(() => this.picked().filter(({ pinned }) => !pinned));

  /** Whether the things picked are held where they stand; null where some are. */
  readonly arePinned = computed<boolean | null>(() => {
    const loose = this.loose().length;
    return loose === 0 ? this.picked().length > 0 : loose === this.picked().length ? false : null;
  });

  /** Holds things where they stand while the map is made, or lets them be moved again. */
  pin(on: boolean, things: readonly SceneThing[] = this.picked()): void {
    if (things.length < 1) return;
    this.commit(
      withChanged(
        this.all(),
        things.map(({ pinned: _pinned, ...thing }) => (on ? { ...thing, pinned: true } : thing))
      )
    );
  }

  /** Has another thing take the place of each of those picked: where it stood and as it was turned, at its own size. */
  swapFor(thing: ThingInHand): void {
    this.swapping.set(false);
    this.change((things) =>
      things.map(({ look: { locked }, ...was }) => {
        const { turn: _turn, lift: _lift, ...other } = thing;
        return { ...was, ...other, look: { ...other.look, locked } };
      })
    );
  }

  private grid(): CellGrid {
    const { cols, rows, cellPx, gridType } = this.state.current;
    return cellGridOf(cols, rows, cellPx, gridType);
  }

  /** The cells walls stand on, told by the things of the map that are walls. */
  private readonly walls = computed<ReadonlySet<string>>(
    () => new Set(this.all().filter(isWall).flatMap(cellsFilledBy))
  );

  /** Where a thing let go at a point comes to stand: against a wall for one with a back, unless the hand asks to be free. */
  private standOf(thing: ThingShape & Pick<SceneThing, 'look'>, at: MapSpot, free: boolean): ThingStand {
    const loose = free || !this.state.snapEnabled();
    const wall =
      !loose && hasBack(thing)
        ? againstWall(thing, at, this.grid(), (col, row) => this.walls().has(`${col},${row}`))
        : null;
    return wall ?? settled(thing, at, this.grid(), loose);
  }

  private commit(things: readonly SceneThing[]): void {
    this.state.applyCommitted((scene) => {
      if (things.length > 0 || scene.things) scene.things = things;
    });
  }

  /** Picks the things given and no others, or adds them to those picked, taking away any picked already. */
  pick(ids: Iterable<string>, adding = false): void {
    const chosen = withTheirGroups(this.all(), ids);
    if (!adding) return this.pickedIds.set(chosen);
    const picked = new Set(this.pickedIds());
    const has = [...chosen].every((id) => picked.has(id));
    for (const id of chosen)
      if (has) picked.delete(id);
      else picked.add(id);
    this.pickedIds.set(picked);
  }

  pickAll(): void {
    this.pickedIds.set(new Set(this.free().map(({ id }) => id)));
  }

  /** The things in sight that are not held where they stand, which are gathered up many at a time. */
  private free(): SceneThing[] {
    return this.seen().filter(({ pinned }) => !pinned);
  }

  /** The thing a press at a point takes hold of. */
  at(spot: MapSpot): SceneThing | null {
    return thingAt(this.seen(), spot);
  }

  /** Picks the things a box drawn over the map holds, with those picked before it where it adds to them. */
  pickWithin(from: MapSpot, to: MapSpot, before: ReadonlySet<string> = new Set()): void {
    const held = thingsWithin(this.free(), from, to).map(({ id }) => id);
    this.pickedIds.set(new Set([...before, ...withTheirGroups(this.all(), held)]));
  }

  /** Which things are picked now, for a box that adds to them. */
  pickedNow(): ReadonlySet<string> {
    return this.pickedIds();
  }

  /** Takes a thing in hand, to be set down where the map is pressed, or lets go of what was held. */
  hold(thing: ThingInHand | null): void {
    this.inHand.set(thing);
    this.inHandAt.set(null);
    this.reach.set(null);
    if (thing) this.pickedIds.set(new Set());
  }

  /** Brings what is held over a point of the map. */
  bring(at: MapSpot | null, free = false): void {
    const thing = this.inHand();
    const { cols, rows } = this.state.current;
    const over = at !== null && at.x >= 0 && at.y >= 0 && at.x <= cols && at.y <= rows;
    this.inHandAt.set(thing && at && over ? this.standOf(thing, at, free) : null);
    const strews = thing !== null && this.laying() === 'strew' && at !== null && over;
    this.reach.set(strews ? { x: at.x, y: at.y, radius: this.strewing().radius } : null);
  }

  /** Sets what is held down where it was brought to, keeping it in hand for another, and picks it. */
  setDown(): boolean {
    const thing = this.inHand();
    const stand = this.inHandAt();
    if (!thing || !stand) return false;
    const made: SceneThing = { ...thing, ...stand, id: newId() };
    this.commit([...this.all(), made]);
    this.pickedIds.set(new Set([made.id]));
    return true;
  }

  /**
   * Begins a stroke that lays what is held along the way of the hand, one to a cell or strewn, or that clears
   * such things off it: one step of the history from here until {@link endStroke}.
   */
  beginStroke(at: MapSpot, clears: boolean): void {
    const before = this.all();
    const taken = new Set(
      before.filter(({ look }) => look.height >= TAKES_FROM).flatMap((thing) => cellsFilledBy(thing))
    );
    this.pickedIds.set(new Set());
    this.stroke = { clears, before, last: at, passed: new Set(), taken, changed: false };
    this.strokeTo(at);
  }

  /** Goes on with the stroke to a point. */
  strokeTo(at: MapSpot): void {
    const { stroke } = this;
    const thing = this.inHand();
    if (!stroke || !thing) return;
    const grid = this.grid();
    const strews = this.laying() === 'strew';
    const way = cellsAlong(stroke.last, at, grid);
    const cells = strews ? way.flatMap((cell) => cellsAbout(cell, this.strewing().radius, grid)) : way;
    stroke.last = at;
    const fresh = cells.filter(({ key }) => !stroke.passed.has(key) && stroke.passed.add(key));
    if (fresh.length < 1) return;
    const things = stroke.clears ? this.clearedOf(fresh, thing) : this.laidOn(fresh, thing, stroke.taken, strews);
    if (things.length === this.all().length) return;
    stroke.changed = true;
    this.state.current.things = things;
    this.state.bump();
  }

  private laidOn(
    cells: readonly (MapSpot & { readonly key: string })[],
    thing: ThingInHand,
    taken: Set<string>,
    strews: boolean
  ): readonly SceneThing[] {
    const laid: SceneThing[] = [];
    for (const cell of cells) {
      if (taken.has(cell.key)) continue;
      const made = strews
        ? strewnInCell(thing, cell, this.strewing(), Math.random, newId())
        : laidInCell(thing, cell, newId());
      if (!made) continue;
      const filled = strews ? [cell.key] : cellsFilledBy(made);
      if (filled.some((key) => taken.has(key))) continue;
      laid.push(made);
      if (thing.look.height >= TAKES_FROM) for (const key of filled) taken.add(key);
    }
    return laid.length > 0 ? [...this.all(), ...laid] : this.all();
  }

  /** The things of the map without those like the one held that stand in the cells given. */
  private clearedOf(cells: readonly { readonly key: string }[], { look }: ThingInHand): readonly SceneThing[] {
    const swept = new Set(cells.map(({ key }) => key));
    return this.all().filter(
      ({ x, y, look: its, pinned }) =>
        pinned || its.model !== look.model || its.name !== look.name || !swept.has(`${Math.floor(x)},${Math.floor(y)}`)
    );
  }

  /** Ends the stroke, as one step where anything came of it. */
  endStroke(): void {
    const { stroke } = this;
    this.stroke = null;
    if (stroke?.changed) this.state.endGesture();
  }

  /** Calls the stroke off, the things as they were before it. */
  callOffStroke(): void {
    const { stroke } = this;
    this.stroke = null;
    if (!stroke?.changed) return;
    this.state.current.things = stroke.before;
    this.state.bump();
  }

  /** Turns what is held, or else the things picked, by degrees clockwise. */
  turn(deg: number): void {
    const held = this.inHand();
    if (held) {
      const turn = wholeTurn(held.turn + deg);
      this.inHand.set({ ...held, turn });
      this.inHandAt.update((stand) => (stand ? { ...stand, turn } : stand));
      return;
    }
    this.move((things) => turnedTogether(things, deg));
  }

  /** Makes what is held, or else the things picked, larger or smaller by as much. */
  resize(by: number): void {
    const held = this.inHand();
    if (held) {
      const [{ id: _id, x: _x, y: _y, ...sized }] = resized([{ ...held, id: '', x: 0, y: 0 }], by);
      this.inHand.set(sized);
      return;
    }
    this.move((things) => resized(things, by));
  }

  /** Moves the things picked by so many cells. */
  nudge(x: number, y: number): void {
    this.move((things) => things.map((thing) => ({ ...thing, x: thing.x + x, y: thing.y + y })));
  }

  /** Changes how the things picked stand as one step, but for those held where they stand. */
  private move(how: (things: readonly SceneThing[]) => readonly SceneThing[]): void {
    const loose = this.loose();
    if (loose.length > 0) this.commit(withChanged(this.all(), how(loose)));
  }

  /** Changes the things picked as one step. */
  change(how: (things: readonly SceneThing[]) => readonly SceneThing[]): void {
    const picked = this.picked();
    if (picked.length > 0) this.commit(withChanged(this.all(), how(picked)));
  }

  /** Sets copies of the things picked down beside them and picks the copies. */
  copy(shift: MapSpot = COPY_SHIFT): void {
    const made = copied(this.picked(), shift, newId).map(({ pinned: _pinned, ...thing }) => thing);
    if (made.length < 1) return;
    this.commit([...this.all(), ...made]);
    this.pickedIds.set(new Set(made.map(({ id }) => id)));
  }

  /** Takes the things picked off the map, but for those held where they stand. */
  remove(): boolean {
    const going = new Set(this.loose().map(({ id }) => id));
    const kept = this.all().filter(({ id }) => !going.has(id));
    if (kept.length === this.all().length) return false;
    this.commit(kept);
    this.pickedIds.update((ids) => new Set([...ids].filter((id) => !going.has(id))));
    return true;
  }

  /** Whether the things picked are all of one group already. */
  readonly isGrouped = computed(() => {
    const [first, ...rest] = this.picked();
    return !!first?.group && rest.every(({ group }) => group === first.group);
  });

  /** Makes the things picked one group, moved together from now on, or lets them go their own ways again. */
  toggleGroup(): void {
    const group = this.isGrouped() ? undefined : newId();
    this.change((things) =>
      things.map(({ group: _group, ...thing }) => (group === undefined ? thing : { ...thing, group }))
    );
  }

  /** Takes hold of the things picked at a point, to carry them until {@link letGo}. */
  takeHold(from: MapSpot): void {
    this.carried = { from, stood: this.loose(), moved: false };
  }

  /**
   * Carries the things taken hold of to a point: one alone comes to stand as it would let go there, and
   * several keep how they stand to one another, moved by whole half cells unless the hand is free.
   */
  carry(to: MapSpot, free = false): void {
    const { carried } = this;
    if (!carried || carried.stood.length < 1) return;
    const x = to.x - carried.from.x;
    const y = to.y - carried.from.y;
    if (!carried.moved && Math.hypot(x, y) < LEAST_CARRY) return;
    carried.moved = true;
    const { stood } = carried;
    const loose = free || !this.state.snapEnabled();
    const step = (by: number) => (loose ? by : Math.round(by * 2) / 2);
    const moved =
      stood.length === 1
        ? [{ ...stood[0], ...this.standOf(stood[0], { x: stood[0].x + x, y: stood[0].y + y }, free) }]
        : stood.map((thing) => ({ ...thing, x: thing.x + step(x), y: thing.y + step(y) }));
    this.show(moved);
  }

  /** Turns the one thing picked to face a point, by whole steps unless the hand is free, until {@link letGo}. */
  face(towards: MapSpot, free = false): void {
    const [thing] = this.loose();
    if (!thing) return;
    this.carried ??= { from: towards, stood: [thing], moved: false };
    this.carried.moved = true;
    const deg = (Math.atan2(thing.x - towards.x, towards.y - thing.y) * 180) / Math.PI;
    this.show([{ ...thing, turn: wholeTurn(free ? deg : Math.round(deg / FACE_STEP) * FACE_STEP) }]);
  }

  /** Shows things as they are while a hand has them, which is no step of the history until it lets go. */
  private show(changed: readonly SceneThing[]): void {
    this.state.current.things = withChanged(this.all(), changed);
    this.state.bump();
  }

  /** Lets go of the things taken hold of where they are now, as one step; answers whether they were moved. */
  letGo(): boolean {
    const moved = this.carried?.moved === true;
    this.carried = null;
    if (moved) this.state.endGesture();
    return moved;
  }

  /** Puts the things taken hold of back where they stood, as if they had not been touched. */
  putBack(): void {
    const { carried } = this;
    this.carried = null;
    if (carried?.moved) this.show(carried.stood);
  }
}
