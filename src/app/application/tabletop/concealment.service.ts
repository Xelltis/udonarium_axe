import { inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FloorPictureService } from '@axe/application/tabletop/floor-picture.service';
import { WhiteBoardService } from '@axe/application/tabletop/white-board.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Coin } from '@axe/domain/coin/coin';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { EffectField } from '@axe/domain/effect/effect-field';
import { findByReference } from '@axe/domain/hotbar/hotbar-reference';
import { Room } from '@axe/domain/peer/room';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import {
  CONCEALED_LOCATION,
  isPutOutOfSight,
  waitsOutOfSight,
} from '@axe/domain/tabletop/board-switch/concealed-place';
import { BoardStash, stashOf } from '@axe/domain/tabletop/board-switch/concealment';
import { knownHere } from '@axe/domain/tabletop/board-switch/my-sight-seat';
import { mapSwitchActions, SwitchTargetRef } from '@axe/domain/tabletop/board-switch/switch-definition';
import { FloorPicture, hasRoomToBringBackFloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { RangeArea } from '@axe/domain/tabletop/range';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TableRuler } from '@axe/domain/tabletop/table-ruler';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { benchIdOf, locationOnBench, TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

/** How far up the things a thing is held in are followed for a change, as `outOfSightHolderOf` does. */
const MOST_HOLDERS_FOLLOWED = 64;

/**
 * The kinds of thing that stand on a table by where they are, rather than by hanging under it. A card
 * is one only while it lies loose on the table, rather than in a deck or a hand.
 */
const PLACED_KINDS = [
  GameCharacter,
  TextNote,
  DiceSymbol,
  Coin,
  CardStack,
  Card,
  RangeArea,
  TableRuler,
  EffectField,
] as const;

/**
 * The kinds of thing that hang under their table and are put out of sight into its stash, listed in
 * this order: the blocks, the covers, the pictures laid on the floor, the lights, the white boards and
 * the ambiences.
 */
const STASHED_KINDS = [Terrain, GameTableMask, FloorPicture, LightSource, WhiteBoard, TableAmbience] as const;

/**
 * Puts things on the table out of sight, and brings them back, for switches and for the master.
 *
 * A block, a cover, a picture laid on the floor, a light, a white board or an ambience hangs under its
 * table and goes into the table's stash; a piece, a note, a die, a coin, a deck, a card lying loose, a
 * range, a ruler or an effect left standing stands where it stands and is moved to the concealed
 * place. Either way it keeps where it was, so bringing it back sets it down exactly where the master
 * left it.
 */
@Injectable({ providedIn: 'root' })
export class ConcealmentService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly floorPictures = inject(FloorPictureService);
  private readonly boards = inject(WhiteBoardService);
  private get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }

  /** What stands on the table being looked at and could be put out of sight. */
  concealable(): TabletopObject[] {
    this.track();
    return this.concealableOn(this.tableSelecter.viewTable);
  }

  /**
   * Everything the master has put out of sight, on every table. A piece waiting on a bench only the master
   * sees is on the table for the master, and is not among them.
   */
  concealed(): TabletopObject[] {
    this.track();
    const stashed: TabletopObject[] = [];
    for (const table of this.objectStore.getObjects<GameTable>(GameTable)) {
      this.objectChange.membershipVersionOf(table.identifier)();
      const stash = stashOf(table);
      if (!stash) continue;
      this.objectChange.versionOf(stash.identifier)();
      for (const child of stash.children) if (child instanceof TabletopObject) stashed.push(child);
    }
    return [...stashed, ...this.placed().filter((object) => isHandConcealed(object))];
  }

  /** Whether something is out of sight just now. */
  isConcealed(object: TabletopObject): boolean {
    return isPutOutOfSight(object);
  }

  /**
   * Whether this seat knows of a thing however the master may have put it out of sight, as a window
   * about it may stand only where it does (`knowsOfOutOfSight`). Asked of the seat itself: a master
   * looking at the table as a player would is still the master. Read as a signal, it follows the
   * thing, what it is held in and this seat.
   */
  isKnownHere(object: GameObject): boolean {
    this.objectChange.trackMyCursor();
    let held: GameObject | null = object;
    for (let depth = 0; held && depth < MOST_HOLDERS_FOLLOWED; depth++) {
      this.objectChange.versionOf(held.identifier)();
      held = held instanceof ObjectNode ? held.parent : null;
    }
    return knownHere(object);
  }

  /** The thing a switch names, among the things given. */
  find(ref: SwitchTargetRef, among: readonly TabletopObject[]): TabletopObject | null {
    if (ref.identifier.length < 1 && ref.name.trim().length < 1) return null;
    return findByReference(among, ref.identifier, ref.name.trim())?.thing ?? null;
  }

  /**
   * Points the actions of switches that bring something back or put it out of sight at what they name
   * by the identifier it has in this room, for the switches of something just read in from a file: all
   * of them where a whole room was read. Everything read comes in under identifiers of its own, so a
   * switch would otherwise find what it names by the name alone, which a seat holding only the shell
   * of a thing put out of sight, as a player's on a room server does, cannot read.
   *
   * A thing is looked for as a press would look for it (`find`): among what is out of sight for one
   * that brings it back, and among what stands on the switch's table for one that puts it away. Where
   * it is not there, it is looked for where it would be once the other kind of action had moved it,
   * as a pair of switches showing and hiding the same door name it. What is not found is left named
   * as it was.
   */
  relinkSwitchesOf(read: GameObject | null): void {
    const switches = read instanceof Room ? this.objectStore.getObjects<BoardSwitch>(BoardSwitch) : switchesUnder(read);
    for (const one of switches) {
      const definition = one.def;
      const table = tableOf(one);
      let changed = false;
      const relinked = mapSwitchActions(definition, (action) => {
        if (action.kind !== 'reveal' && action.kind !== 'conceal') return action;
        const away = () => this.concealed();
        const here = () => this.concealableOn(table);
        const places = action.kind === 'reveal' ? [away, here] : [here, away];
        const found = firstFound(places, (among) => this.find(action.target, among()));
        if (!found || found.identifier === action.target.identifier) return action;
        changed = true;
        return { ...action, target: { ...action.target, identifier: found.identifier } };
      });
      if (changed) one.write(relinked);
    }
  }

  /**
   * Puts something out of sight, answering whether it went (see {@link canConceal}). A white board
   * puts what stands on it back on the table first, where it appeared to be, as taking it down does. A
   * piece waiting on a bench is off the bench then.
   */
  conceal(object: TabletopObject): boolean {
    if (!this.canConceal(object)) return false;
    const table = object.parent;
    if (isStashedKind(object) && table instanceof GameTable) {
      if (object instanceof WhiteBoard) this.boards.clear(object);
      const stash = stashOf(table) ?? this.makeStash(table);
      stash.appendChild(object);
      return true;
    }
    if (benchIdOf(object) !== '') object.location = locationOnBench(object.location, '');
    object.setLocation(CONCEALED_LOCATION);
    return true;
  }

  /**
   * Whether something could be put out of sight just now (see {@link conceal}): a thing of a kind that
   * can, hanging under its table or standing on it, and not out of sight already. A white board goes
   * only where this seat may take off everything set on it (`WhiteBoardService.mayTakeDown`).
   */
  canConceal(object: TabletopObject): boolean {
    if (this.isConcealed(object)) return false;
    if (isStashedKind(object) && object.parent instanceof GameTable) {
      return !(object instanceof WhiteBoard) || this.boards.mayTakeDown(object);
    }
    return (isPlacedKind(object) || isStashedKind(object)) && object.isVisibleOnTable;
  }

  /**
   * Whether the place something put out of sight comes back to has room for it: always, but for a
   * picture laid on the floor, which comes back only to a table that lays fewer than it may
   * (`hasRoomToBringBackFloorPicture`).
   */
  hasRoomToReveal(object: TabletopObject): boolean {
    const table = object.parent instanceof BoardStash ? object.parent.parent : null;
    return !(object instanceof FloorPicture) || !table || hasRoomToBringBackFloorPicture(table);
  }

  /**
   * Brings something back to where it was put out of sight, answering whether it came. Nothing comes
   * back where its place has no room for it (see {@link hasRoomToReveal}), and nothing is said.
   */
  reveal(object: TabletopObject): boolean {
    const stash = object.parent;
    if (stash instanceof BoardStash) {
      const table = stash.parent;
      if (!(table instanceof GameTable) || !this.hasRoomToReveal(object)) return false;
      table.appendChild(object);
      return true;
    }
    if (!isHandConcealed(object)) return false;
    object.setLocation('table');
    return true;
  }

  /**
   * Brings something back as a person asked on this screen, from the table's menu or by pressing a
   * switch, answering whether it came: as {@link reveal} does, telling this seat why where its place
   * has no room for it.
   */
  revealByHand(object: TabletopObject): boolean {
    if (this.hasRoomToReveal(object)) return this.reveal(object);
    this.floorPictures.tellTableFull();
    return false;
  }

  /**
   * Sets out a copy of something put out of sight where it was put away, on the table it was put
   * away from, the thing itself staying out of sight, and answers the copy. The copy carries none of
   * the switches of the thing, so that a press setting out copies does not set out more switches to
   * press, and lies on top of what it lies among. Null for something not out of sight, and where
   * there is no room for it (see {@link hasRoomToReveal}), telling this seat why.
   */
  copyOut(object: TabletopObject): TabletopObject | null {
    const stash = object.parent;
    const table = stash instanceof BoardStash ? stash.parent : null;
    if (stash instanceof BoardStash ? !(table instanceof GameTable) : object.location.name !== CONCEALED_LOCATION) {
      return null;
    }
    if (!this.hasRoomToReveal(object)) {
      this.floorPictures.tellTableFull();
      return null;
    }
    const copy = object.clone();
    for (const one of switchesUnder(copy)) one.destroy();
    if (table) table.appendChild(copy);
    else copy.location = { name: 'table', x: copy.location.x, y: copy.location.y };
    if (liesInLayers(copy)) copy.toTopmost();
    return copy;
  }

  private makeStash(table: GameTable): BoardStash {
    const stash = new BoardStash();
    stash.initialize();
    table.appendChild(stash);
    return stash;
  }

  /** What stands on a table and could be put out of sight. */
  private concealableOn(table: GameTable | null): TabletopObject[] {
    const hanging: TabletopObject[] = table ? STASHED_KINDS.flatMap((kind) => hangingOf(table, kind)) : [];
    for (const object of hanging) this.objectChange.versionOf(object.identifier)();
    return [...hanging, ...this.placed().filter((object) => object.isVisibleOnTable)];
  }

  /**
   * Everything that stands where it stands, each followed: being put out of sight or brought back
   * moves a thing rather than adding or removing it, so a list built from these hears it only
   * from the thing itself.
   */
  private placed(): TabletopObject[] {
    const placed = PLACED_KINDS.flatMap((kind) => this.objectStore.getObjects<TabletopObject>(kind));
    for (const object of placed) this.objectChange.versionOf(object.identifier)();
    return placed;
  }

  private track(): void {
    for (const kind of PLACED_KINDS) this.objectChange.collectionOf(kind.aliasName)();
    for (const kind of STASHED_KINDS) this.objectChange.collectionOf(kind.aliasName)();
    this.objectChange.versionOf(this.tableSelecter.identifier)();
    const table = this.tableSelecter.viewTable;
    if (table) this.objectChange.trackFieldsAndMembers(table.identifier);
  }
}

/** The things of a kind hanging under a table, in the order it holds them. */
function hangingOf(table: GameTable, kind: (typeof STASHED_KINDS)[number]): TabletopObject[] {
  return table.children.filter((child): child is TabletopObject => child instanceof kind);
}

/** What the first of several places to look answers, looking no further once one answers. */
function firstFound<P, T>(places: readonly P[], look: (place: P) => T | null): T | null {
  for (const place of places) {
    const found = look(place);
    if (found) return found;
  }
  return null;
}

/** The switches hung under a thing or anything under it, itself included where it is one. */
function switchesUnder(read: GameObject | null): BoardSwitch[] {
  if (read instanceof BoardSwitch) return [read];
  if (!(read instanceof ObjectNode)) return [];
  return read.children.flatMap((child) => switchesUnder(child));
}

/** The table a switch stands on, through whatever it hangs under; null where it stands on none. */
function tableOf(one: BoardSwitch): GameTable | null {
  let at: ObjectNode | null = one.parent;
  for (let depth = 0; at && depth < MOST_HOLDERS_FOLLOWED; depth++) {
    if (at instanceof GameTable) return at;
    at = at.parent;
  }
  return null;
}

/** Whether a thing lies in layers with others of its kind, one brought on top of the rest by `toTopmost`. */
function liesInLayers(thing: TabletopObject): thing is TabletopObject & { toTopmost(): void } {
  return typeof (thing as { toTopmost?: unknown }).toTopmost === 'function';
}

/** Whether a thing stands in the concealed place for having been put there, not for waiting on a bench only the master sees. */
function isHandConcealed(object: TabletopObject): boolean {
  return object.location.name === CONCEALED_LOCATION && !waitsOutOfSight(object);
}

/** Whether a thing is of a kind put out of sight into its table's stash. */
function isStashedKind(object: TabletopObject): boolean {
  return STASHED_KINDS.some((kind) => object instanceof kind);
}

/** Whether a thing is of a kind put out of sight by moving it to the concealed place. */
function isPlacedKind(object: TabletopObject): boolean {
  return PLACED_KINDS.some((kind) => object instanceof kind);
}
