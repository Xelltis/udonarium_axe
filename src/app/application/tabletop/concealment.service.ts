import { inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FloorPictureService } from '@axe/application/tabletop/floor-picture.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Coin } from '@axe/domain/coin/coin';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { findByReference } from '@axe/domain/hotbar/hotbar-reference';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import {
  CONCEALED_LOCATION,
  isPutOutOfSight,
  knowsOfOutOfSight,
} from '@axe/domain/tabletop/board-switch/concealed-place';
import { BoardStash, stashOf } from '@axe/domain/tabletop/board-switch/concealment';
import { SwitchTargetRef } from '@axe/domain/tabletop/board-switch/switch-definition';
import { FloorPicture, hasRoomToBringBackFloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';

/** How far up the things a thing is held in are followed for a change, as `outOfSightHolderOf` does. */
const MOST_HOLDERS_FOLLOWED = 64;

/** The kinds of thing that stand on a table by where they are, rather than by hanging under it. */
const PLACED_KINDS = [GameCharacter, TextNote, DiceSymbol, Coin, CardStack] as const;

/**
 * The kinds of thing that hang under their table and are put out of sight into its stash, listed in
 * this order: the blocks, the covers and the pictures laid on the floor.
 */
const STASHED_KINDS = [Terrain, GameTableMask, FloorPicture] as const;

/**
 * Puts things on the table out of sight, and brings them back, for switches and for the master.
 *
 * A block, a cover or a picture laid on the floor hangs under its table and goes into the table's
 * stash; a piece, a note, a die, a coin or a deck stands where it stands and is moved to the concealed
 * place. Either way it keeps where it was, so bringing it back sets it down exactly where the master
 * left it.
 */
@Injectable({ providedIn: 'root' })
export class ConcealmentService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly floorPictures = inject(FloorPictureService);
  private get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }

  /** What stands on the table being looked at and could be put out of sight. */
  concealable(): TabletopObject[] {
    this.track();
    const table = this.tableSelecter.viewTable;
    const hanging: TabletopObject[] = table ? STASHED_KINDS.flatMap((kind) => hangingOf(table, kind)) : [];
    for (const object of hanging) this.objectChange.versionOf(object.identifier)();
    return [...hanging, ...this.placed().filter((object) => object.location.name === 'table')];
  }

  /** Everything the master has put out of sight, on every table. */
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
    return [...stashed, ...this.placed().filter((object) => object.location.name === CONCEALED_LOCATION)];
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
    const my = PeerCursor.myCursor;
    return knowsOfOutOfSight(object, { userId: my?.userId ?? '', isGameMaster: my?.isGameMaster ?? false });
  }

  /** The thing a switch names, among the things given. */
  find(ref: SwitchTargetRef, among: readonly TabletopObject[]): TabletopObject | null {
    if (ref.identifier.length < 1 && ref.name.trim().length < 1) return null;
    return findByReference(among, ref.identifier, ref.name.trim())?.thing ?? null;
  }

  /** Puts something out of sight, answering whether it went. */
  conceal(object: TabletopObject): boolean {
    if (this.isConcealed(object)) return false;
    const table = object.parent;
    if (isStashedKind(object) && table instanceof GameTable) {
      const stash = stashOf(table) ?? this.makeStash(table);
      stash.appendChild(object);
      return true;
    }
    if (object.location.name !== 'table') return false;
    object.setLocation(CONCEALED_LOCATION);
    return true;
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
    if (object.location.name !== CONCEALED_LOCATION) return false;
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

  private makeStash(table: GameTable): BoardStash {
    const stash = new BoardStash();
    stash.initialize();
    table.appendChild(stash);
    return stash;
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

/** Whether a thing is of a kind put out of sight into its table's stash. */
function isStashedKind(object: TabletopObject): boolean {
  return STASHED_KINDS.some((kind) => object instanceof kind);
}
