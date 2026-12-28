import { computed, DestroyRef, inject, Injectable, Injector, Signal, untracked } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { FloorPictureService } from '@axe/application/tabletop/floor-picture.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { SeatViewPreferenceService } from '@axe/application/ui/seat-view-preference.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import type { XmlLoadedEvent } from '@axe/core/event/domain-events';
import type { GameObject } from '@axe/core/sync/game-object';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { generateUuid } from '@axe/core/util/uuid';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { Coin } from '@axe/domain/coin/coin';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { limitSubjectOfKind, makingOfKind } from '@axe/domain/peer/limit-subject';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { isCarriedAway } from '@axe/domain/tabletop/carried-away';
import { isMastersBench } from '@axe/domain/tabletop/cast-place/cast-place';
import { FloorPicture, laidFloorPicturesOf } from '@axe/domain/tabletop/floor-picture';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { squarePxOf } from '@axe/domain/tabletop/move/move-grid';
import { claimBroughtInPiece } from '@axe/domain/tabletop/ownership';
import { RangeArea } from '@axe/domain/tabletop/range';
import { clampCellPx, rescaleTableContents } from '@axe/domain/tabletop/rescale-table-contents';
import { writtenSeat } from '@axe/domain/tabletop/ride/ride-rules';
import {
  looksDown,
  sameRecommendation,
  sameSeenView,
  seatViewDisplay,
  SeenView,
  seenViewOf,
  ViewRecommendation,
  viewRecommendationOf,
} from '@axe/domain/tabletop/seat-view';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { lightSourcesOn } from '@axe/domain/tabletop/table-lights';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TabletopDisplaySettings } from '@axe/domain/tabletop/tabletop-display';
import { benchIdOf, locationOnBench, surfaceKeyOf, TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
/** What a table carries with it, so that looking at another table brings its own along. */
const TABLE_CHILD_ALIASES = [
  GameTableMask.aliasName,
  Terrain.aliasName,
  TableAmbience.aliasName,
  LightSource.aliasName,
  WhiteBoard.aliasName,
  FloorPicture.aliasName,
];

/** The kinds of thing that may follow a piece, and are on the table only while it is. */
const CARRIED_ALIASES = [RangeArea.aliasName, LightSource.aliasName];

type ObjectIdentifier = string;
type LocationName = string;

/**
 * The kinds kept in the room rather than under a table, which every table shows at the same place:
 * moved with the table in view as its cells change size, out on it or put out of sight from it.
 */
const SHARED_KINDS = [GameCharacter, Card, CardStack, RangeArea, TextNote, Coin, DiceSymbol] as const;

/** A thing as a save wrote it, to be made in the room, and where it is laid if it goes on the table. */
export interface WrittenThing extends Pick<XmlLoadedEvent, 'xmlElement' | 'dropPoint' | 'along'> {
  /**
   * The point of the table it is laid at, in table px, rather than the one under `dropPoint` on the page;
   * under the pointer where neither is said.
   */
  readonly at?: PointerCoordinate;
}

@Injectable({ providedIn: 'root' })
export class TabletopService {
  /**
   * Fetches what picking and laying pictures on the floor need only when a piece is dropped: picking
   * reads the table through this service, so it cannot be asked for while this one is being made.
   */
  private readonly injector = inject(Injector);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectSerializer = inject(ObjectSerializer);
  private get chatTabList(): ChatTabList {
    return ChatTabList.instance;
  }
  get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }
  private readonly objectChange = inject(ObjectChangeService);
  private readonly seatView = inject(SeatViewPreferenceService);
  private readonly destroyRef = inject(DestroyRef);

  private _emptyTable: GameTable = new GameTable('');
  /** The table in view, or an empty placeholder table when there is none, so callers never have to check. */
  get currentTable(): GameTable {
    const table = this.tableSelecter.viewTable;
    return table ? table : this._emptyTable;
  }

  /**
   * The table in view, told again as another table comes into view or a field of the table itself is
   * written, and not as anything on it changes, a block, a light or the ground as it is painted: what
   * reads the table's own fields alone, its grid, walls or weather, follows this. It hands back the same
   * table every time, so it always counts as changed, or a new field would never reach anything
   * downstream. What finds the blocks, the pictures or the layers under the table follows
   * {@link currentTableMembers}, and what needs only which table is in view {@link tableInView}.
   */
  readonly currentTableFields = computed(
    () => {
      this.objectChange.versionOf(this.tableSelecter.identifier)();
      const table = this.currentTable;
      this.objectChange.fieldsVersionOf(table.identifier)();
      return table;
    },
    { equal: () => false }
  );

  /**
   * The table in view, told again as another table comes into view, a field of the table itself is
   * written, or something is put directly under it or taken from under it; not as anything written on
   * what is under it. What finds the things under the table follows this, and reads the version of
   * each thing it reads.
   */
  readonly currentTableMembers = computed(
    () => {
      this.objectChange.versionOf(this.tableSelecter.identifier)();
      const table = this.currentTable;
      this.objectChange.trackFieldsAndMembers(table.identifier);
      return table;
    },
    { equal: () => false }
  );

  /**
   * Which table is in view, by its identifier: told only as another table comes into view, not as the
   * table or anything on it changes.
   */
  readonly tableInView: Signal<string> = computed(() => this.currentTableFields().identifier);

  /** What a seat that has chosen no way of looking is shown the table in view by. */
  readonly viewRecommendation: Signal<ViewRecommendation> = computed(
    () => this.recommendationFor(this.currentTableFields()),
    { equal: sameRecommendation }
  );
  /** How this seat looks at the table in view now, by its own choice or as recommended. */
  readonly seenView: Signal<SeenView> = computed(() => seenViewOf(this.seatView.choice(), this.viewRecommendation()), {
    equal: sameSeenView,
  });
  /** Whether this seat looks straight down on the table, as on a map or on a screen laid on a table. */
  readonly mode2d: Signal<boolean> = computed(() => looksDown(this.seenView().view));
  /** Whether this seat looks down on the table corner on, at a tilt that is held and without perspective. */
  readonly isometric: Signal<boolean> = computed(() => this.seenView().isometric);
  /**
   * Whether this seat would look straight down on the table as it stands at this moment, for what is made
   * on a table that has only just come into view and has not been told of yet.
   */
  looksDownNow(): boolean {
    return looksDown(seenViewOf(this.seatView.choice(), this.recommendationFor(this.currentTable)).view);
  }

  /**
   * What is recommended for a table: what something going on recommends in its place, with what the table
   * still says to those who look down on it whichever way, or the table's own.
   */
  private recommendationFor(table: GameTable): ViewRecommendation {
    const own = viewRecommendationOf(table);
    const suggested = this.seatView.suggested();
    return suggested ? { ...suggested, advised: own.advised } : own;
  }
  /**
   * How the flat table is drawn and reached, feature by feature.
   *
   * The screen in front of this reader decides by the way it looks at the table, falling back to the
   * table for whatever it has never been told.
   */
  readonly display: Signal<TabletopDisplaySettings> = computed(() =>
    seatViewDisplay(this.seatView.choice(), this.seenView().view, this.currentTableFields())
  );
  /** Perspective is dropped for a table looked at isometrically, and for one looked straight down on where the seat asks. */
  readonly orthographicProjection: Signal<boolean> = computed(
    () => this.isometric() || (this.mode2d() && this.display().orthographicProjection)
  );
  readonly imageBillboard: Signal<boolean> = computed(() => this.currentTableFields().imageBillboard);
  /** How wide one square is meant to measure on the glass. */
  readonly cellMm: Signal<number> = computed(() => this.display().cellMm);
  readonly gridSize: Signal<number> = computed(() => this.currentTableFields().gridSize);
  /** The size of a square in px: a cell, or several across where the table counts squares of several. */
  readonly squarePx: Signal<number> = computed(() => squarePxOf(this.currentTableFields()));
  /** What shape the table's cells are, which anything cut to a cell is shaped by. */
  readonly gridType: Signal<GridType> = computed(() => this.currentTableFields().gridType);

  private locationMap: Map<ObjectIdentifier, LocationName> = new Map();
  private surfaceMap: Map<ObjectIdentifier, string> = new Map();
  /**
   * The bench each piece waits on, and for a board whether only the master sees it and whether it stands
   * on every table.
   */
  private benchMap: Map<ObjectIdentifier, string> = new Map();
  private parentMap: Map<ObjectIdentifier, ObjectIdentifier> = new Map();
  private characterCache = new TabletopCache<GameCharacter>(() => {
    const seesHidden = PeerCursor.isMyselfGameMaster;
    return this.objectStore
      .getObjects(GameCharacter)
      .filter((piece) => (seesHidden ? piece.isSetOut : piece.isVisibleOnTable) && !this.waitsByAnotherTable(piece));
  });
  private cardCache = new TabletopCache<Card>(() =>
    this.objectStore.getObjects(Card).filter((obj) => obj.isVisibleOnTable)
  );
  private cardStackCache = new TabletopCache<CardStack>(() =>
    this.objectStore.getObjects(CardStack).filter((obj) => obj.isVisibleOnTable)
  );
  private tableMaskCache = new TabletopCache<GameTableMask>(() => {
    const viewTable = this.tableSelecter.viewTable;
    return viewTable ? viewTable.masks : [];
  });
  private rangeCache = new TabletopCache<RangeArea>(() =>
    this.objectStore
      .getObjects(RangeArea)
      .filter((obj) => obj.isVisibleOnTable && !isCarriedAway(obj.followingCharacterIdentifier))
  );
  private lightSourceCache = new TabletopCache<LightSource>(() => lightSourcesOn(this.tableSelecter.viewTable));
  private whiteBoardCache = new TabletopCache<WhiteBoard>(() => {
    const viewTable = this.tableSelecter.viewTable;
    if (!viewTable) return [];
    const boards = viewTable.boardsShown;
    return PeerCursor.isMyselfGameMaster ? boards : boards.filter((board) => !isMastersBench(board));
  });
  private terrainCache = new TabletopCache<Terrain>(() => {
    const viewTable = this.tableSelecter.viewTable;
    return viewTable ? viewTable.terrains : [];
  });
  private ambienceCache = new TabletopCache<TableAmbience>(() => {
    const viewTable = this.tableSelecter.viewTable;
    return viewTable ? viewTable.ambiences : [];
  });
  private floorPictureCache = new TabletopCache<FloorPicture>(() => {
    const viewTable = this.tableSelecter.viewTable;
    return viewTable ? viewTable.floorPictures : [];
  });
  private textNoteCache = new TabletopCache<TextNote>(() =>
    this.objectStore.getObjects(TextNote).filter((obj) => obj.isVisibleOnTable)
  );
  private coinCache = new TabletopCache<Coin>(() =>
    this.objectStore.getObjects(Coin).filter((obj) => obj.isVisibleOnTable)
  );
  private diceSymbolCache = new TabletopCache<DiceSymbol>(() =>
    this.objectStore.getObjects(DiceSymbol).filter((obj) => obj.isVisibleOnTable)
  );

  /**
   * The characters out on the table rather than put away: those waiting on a bench only where the bench is
   * of the table in view, and those on one only the master sees only for the master.
   */
  get characters(): GameCharacter[] {
    return this.characterCache.objects;
  }
  /** The cards out on the table. */
  get cards(): Card[] {
    return this.cardCache.objects;
  }
  /** The card stacks out on the table. */
  get cardStacks(): CardStack[] {
    return this.cardStackCache.objects;
  }
  /** The masks on the table in view. */
  get tableMasks(): GameTableMask[] {
    return this.tableMaskCache.objects;
  }
  /** The ranges out on the table. */
  get ranges(): RangeArea[] {
    return this.rangeCache.objects;
  }
  /** The light sources on the table in view. */
  get lightSources(): LightSource[] {
    return this.lightSourceCache.objects;
  }
  /**
   * The boards standing on the table in view (`GameTable.boardsShown`), its own and those set to stand on
   * every table; a bench only the master sees is among them only for the master.
   */
  get whiteBoards(): WhiteBoard[] {
    return this.whiteBoardCache.objects;
  }
  /** The terrain on the table in view. */
  get terrains(): Terrain[] {
    return this.terrainCache.objects;
  }
  /** The ground effects on the table in view. */
  get ambiences(): TableAmbience[] {
    return this.ambienceCache.objects;
  }
  /**
   * The pictures the table in view lays on its floor (`laidFloorPicturesOf`): every one under it, but
   * where more came to lie there than a table may hold, those in front alone. What draws them, what a
   * press takes hold of, what a drawn box takes in and what the AI is shown all read them here. Read in
   * a computed, it follows the order each says it lies in, as one from behind may come forward.
   */
  get floorPictures(): FloorPicture[] {
    const pictures = this.floorPictureCache.objects;
    for (const picture of pictures) this.objectChange.versionOf(picture.identifier)();
    return laidFloorPicturesOf(pictures);
  }
  /** The notes out on the table rather than put out of sight or sent to the graveyard. */
  get textNotes(): TextNote[] {
    return this.textNoteCache.objects;
  }
  /** The dice out on the table rather than put out of sight or sent to the graveyard. */
  get diceSymbols(): DiceSymbol[] {
    return this.diceSymbolCache.objects;
  }
  /** The coins out on the table. */
  get coins(): Coin[] {
    return this.coinCache.objects;
  }

  /**
   * Gives a table cells of `size` px across, kept to the bounds a cell may take, and moves what is
   * on it to keep to the same cells, what the master has put out of sight among it. The pieces every
   * table shares, such as characters, are moved only when it is the table in view, as that is the table
   * they were placed for (see `rescaleTableContents`); those waiting on a bench are moved with the table the
   * bench is of.
   */
  changeCellSize(table: GameTable, size: number): void {
    const to = clampCellPx(size);
    const from = Number(table.gridSize);
    if (to === from) return;
    const inView = table === this.tableSelecter.viewTable;
    const shared = SHARED_KINDS.flatMap((kind) => this.objectStore.getObjects<TabletopObject>(kind)).filter((thing) => {
      const waitsBy = this.tableWaitedBy(thing);
      return waitsBy ? waitsBy === table : inView;
    });
    rescaleTableContents(table, from, to, shared);
    table.gridSize = to;
  }
  /** The table whose bench a thing waits on; null for one waiting on none, or on one no longer in the room. */
  private tableWaitedBy(thing: TabletopObject): GameTable | null {
    const bench = this.objectStore.get(benchIdOf(thing));
    return bench instanceof WhiteBoard && bench.parent instanceof GameTable ? bench.parent : null;
  }

  /**
   * Whether a piece waits on the bench of a table other than the one in view, which is not drawn there: a
   * bench set to stand on every table stands on the one in view too (`GameTable.boardsShown`).
   */
  private waitsByAnotherTable(piece: GameCharacter): boolean {
    const bench = this.objectStore.get(benchIdOf(piece));
    if (!(bench instanceof WhiteBoard) || bench.standsOnEveryTable) return false;
    return bench.parent instanceof GameTable && bench.parent !== this.tableSelecter.viewTable;
  }

  /** The cursor of every peer in the room, this reader's included. Not cached, unlike the rest. */
  get peerCursors(): PeerCursor[] {
    return this.objectStore.getObjects<PeerCursor>(PeerCursor);
  }

  constructor() {
    this.initialize();
  }

  /**
   * A table came into the room or went out of it, which may change the table in view without the table
   * selecter changing: the chosen table may come after the selecter that chose it, as a room is joined,
   * where the first table stood in for it till then, or one in view may be taken out quietly. Whatever
   * follows the selecter's version (`versionOf`) to find the table in view is told the selecter changed,
   * and what stands on the table in view is found again.
   */
  private tableCameOrWent(): void {
    untracked(() => {
      this.refreshTableInView();
      this.objectChange.notifyChanged(this.tableSelecter.identifier);
    });
  }

  /** Finds again what stands on the table in view, and tells whatever follows each kind of it. */
  private refreshTableInView(): void {
    for (const aliasName of [...TABLE_CHILD_ALIASES, GameCharacter.aliasName]) {
      this.refreshCache(aliasName);
      this.objectChange.notifyCollectionChanged(aliasName);
    }
  }

  /**
   * Keeps the caches of what stands on the table in step. Every change is heard, not only the table's
   * own kinds: a change to an object that is not on the table, or not there any more, refreshes its kind
   * as well.
   */
  private initialize() {
    this.refreshCacheAll();
    this.objectChange.objectAdded$.subscribe((e) => {
      this.refreshCache(e.aliasName);
      if (e.aliasName === GameTable.aliasName) this.tableCameOrWent();
    }, this.destroyRef);
    this.objectChange.objectRemoved$.subscribe((e) => {
      if (e.aliasName === GameTable.aliasName) this.tableCameOrWent();
    }, this.destroyRef);
    this.objectChange.objectChanged$.subscribe((event) => {
      this.followMySeat();
      if (event.identifier === this.currentTable.identifier || event.identifier === this.tableSelecter.identifier) {
        this.refreshTableInView();
        return;
      }

      const object = this.objectStore.get(event.identifier);
      if (!object || !(object instanceof TabletopObject)) {
        this.refreshCache(event.aliasName);
        this.objectChange.notifyCollectionChanged(event.aliasName);
      } else if (this.shouldRefreshCache(object)) {
        this.refreshCache(event.aliasName);
        this.updateMap(object);
        this.objectChange.notifyCollectionChanged(event.aliasName);
        if (object instanceof GameCharacter) this.refreshCarried();
        if (object instanceof WhiteBoard) this.refreshWaiting();
      }
    }, this.destroyRef);
    this.objectChange.objectDeleted$.subscribe((event) => {
      const aliasName = event.aliasName;
      if (!aliasName) {
        this.refreshCacheAll();
      } else {
        this.refreshCache(aliasName);
      }
    }, this.destroyRef);
    this.objectChange.objectRemoved$.subscribe((e) => {
      const aliasName = e.aliasName;
      if (!aliasName) {
        this.refreshCacheAll();
      } else {
        this.refreshCache(aliasName);
      }
    }, this.destroyRef);
    this.objectChange.xmlLoaded$.subscribe((event) => {
      if (event.xmlElement.tagName === 'chat-tab') this.takeUpSavedNames(event.xmlElement);
      this.bringInWritten([event]);
    }, this.destroyRef);
  }

  /**
   * Makes in the room what saves hold, those of it this seat may, as one action to take back, and answers
   * what was made. A thing that goes on the table is laid where it is said to go (see {@link WrittenThing}).
   */
  bringInWritten(things: readonly WrittenThing[]): GameObject[] {
    const allowed = things.filter(({ xmlElement }) => this.mayBringIn(xmlElement));
    if (allowed.length < 1) return [];
    const made = this.injector.get(TableHistoryService).recordApart(() => allowed.map((thing) => this.bringIn(thing)));
    if (made.some((object) => object instanceof TabletopObject)) SoundEffect.play(PresetSound.piecePut);
    return made.filter((object): object is GameObject => object !== null);
  }

  /** Makes one thing in the room as it was written, or null where there is no room for it or it cannot be read. */
  private bringIn({ xmlElement, along, dropPoint, at }: WrittenThing): GameObject | null {
    const gameObject = this.objectSerializer.parseXml(xmlElement);

    if (gameObject instanceof FloorPicture && !this.injector.get(FloorPictureService).hasRoomOn(this.currentTable)) {
      gameObject.destroy();
      return null;
    }
    if (gameObject instanceof TabletopObject) {
      const pick = this.injector.get(TablePickService);
      const landing = at ?? (dropPoint ? pick.landingAt(dropPoint.x, dropPoint.y) : pick.landingAtPointer());
      const saved = { x: gameObject.location.x, y: gameObject.location.y, z: gameObject.posZ };
      gameObject.location = {
        ...locationOnBench(gameObject.location, ''),
        x: landing.x - this.gridSize() / 2,
        y: landing.y - this.gridSize() / 2,
      };
      gameObject.posZ = landing.z;
      claimBroughtInPiece(gameObject, PeerCursor.myCursor?.userId ?? '');
      if (gameObject instanceof GameCharacter) gameObject.partyIdentifier = '';
      this.placeToTabletop(gameObject);
      if (gameObject instanceof GameCharacter && along) this.placePartsOf(gameObject, along, saved);
    } else if (gameObject instanceof ChatTab) {
      this.chatTabList.addChatTab(gameObject);
    }

    this.injector.get(ConcealmentService).relinkSwitchesOf(gameObject);
    this.addWhatRoomArchiveLacks();
    return gameObject;
  }

  /**
   * Whether this seat may bring in what a file holds, by the name it is written under: a part of the
   * board, as a table, a terrain, a mask or a light, only where it may change the board
   * (`RolePermissionService.canEditBoard`); a thing laid on the table only where it may make what that
   * makes (`makingOfKind`, `RolePermissionService.canMake`), a character of its own and a range as a
   * player offered nothing else to make may; anything else as whatever reads it answers. This seat is
   * told where it may not. It is asked before anything is read, as reading it would make it in the room.
   */
  private mayBringIn(xmlElement: Element): boolean {
    const permission = this.injector.get(RolePermissionService);
    const tag = xmlElement.tagName;
    const making = makingOfKind(tag);
    const refused =
      limitSubjectOfKind(tag).kind === 'board' && !permission.canEditBoard()
        ? 'feature.roomSettings.boardKeptToMaster'
        : making !== null && !permission.canMake(making)
          ? 'feature.roomSettings.makingKeptFromPlayers'
          : null;
    if (refused === null) return true;
    this.injector.get(SnackbarService).show(this.injector.get(TRANSLATE_FN)(refused));
    return false;
  }

  /**
   * Puts down the parts a piece was saved with as parts of it, standing where they stood against it
   * when it was saved, wherever it was brought to: each is set where the body stands already before
   * it is put down, so it is put there as it stood rather than middle on middle. Each is brought in as the piece was, and is a part
   * of this piece alone, however many times the same file is brought in. Anything among them that is
   * no piece is left out before it is read, as reading it would make it in the room.
   */
  private placePartsOf(body: GameCharacter, along: Element, saved: { x: number; y: number; z: number }): void {
    const userId = PeerCursor.myCursor?.userId ?? '';
    for (const element of Array.from(along.children)) {
      if (element.tagName !== GameCharacter.aliasName) continue;
      element.setAttribute('ridingOn', body.identifier);
      element.setAttribute('rideSeat', writtenSeat('part'));
      const part = this.objectSerializer.parseXml(element);
      if (!(part instanceof GameCharacter)) {
        part?.destroy();
        continue;
      }
      part.location.x = body.location.x + (part.location.x - saved.x);
      part.location.y = body.location.y + (part.location.y - saved.y);
      part.posZ = body.posZ + (part.posZ - saved.z);
      part.location.name = body.location.name;
      claimBroughtInPiece(part, userId);
      part.partyIdentifier = '';
      this.placeToTabletop(part);
    }
  }

  /** Gives every character the data a room archive dropped in from an older version leaves out. */
  private addWhatRoomArchiveLacks(): void {
    for (const character of this.objectStore.getObjects(GameCharacter)) character.addExtendData();
  }

  /**
   * Lets a chat tab read from a file keep the names it and its lines were saved under, when nothing
   * here goes by them, saying first that they are coming back, as a room server, or a seat that saw
   * them deleted, would delete them again. Beside a tab or a line here under any of those names, it
   * comes in as a copy under names of its own, as two under one name would be one to the room; a
   * reply or a quotation within it then points at the copy's line it pointed at before.
   */
  private takeUpSavedNames(element: Element): void {
    const named = [element, ...Array.from(element.querySelectorAll('[identifier]'))];
    const names = named.map((node) => node.getAttribute('identifier') ?? '').filter((name) => name.length > 0);
    if (names.some((name) => this.objectStore.get(name))) {
      const renamed = new Map(names.map((name) => [name, generateUuid()]));
      for (const node of [element, ...Array.from(element.querySelectorAll('*'))]) {
        for (const attribute of ['identifier', 'replyTo', 'quoteOf']) {
          const fresh = renamed.get(node.getAttribute(attribute) ?? '');
          if (fresh) node.setAttribute(attribute, fresh);
        }
      }
      return;
    }
    this.objectStore.announceComingBack(names);
  }

  private readonly hiddenKinds = [GameCharacter.aliasName, WhiteBoard.aliasName];
  private sawHidden = PeerCursor.isMyselfGameMaster;

  /**
   * Reads again what only the master has on the table as this seat comes to be the master's or leaves it.
   * Asked as changes are told, never as a thing is added: one may be made in the middle of a computation,
   * where nothing may be told.
   */
  private followMySeat(): void {
    const seesHidden = PeerCursor.isMyselfGameMaster;
    if (seesHidden === this.sawHidden) return;
    this.sawHidden = seesHidden;
    for (const aliasName of this.hiddenKinds) {
      this.refreshCache(aliasName);
      this.objectChange.notifyCollectionChanged(aliasName);
    }
  }

  private findCache(aliasName: string): TabletopCache<TabletopObject> | null {
    switch (aliasName) {
      case GameCharacter.aliasName:
        return this.characterCache;
      case Card.aliasName:
        return this.cardCache;
      case CardStack.aliasName:
        return this.cardStackCache;
      case GameTableMask.aliasName:
        return this.tableMaskCache;
      case RangeArea.aliasName:
        return this.rangeCache;
      case LightSource.aliasName:
        return this.lightSourceCache;
      case WhiteBoard.aliasName:
        return this.whiteBoardCache;
      case Terrain.aliasName:
        return this.terrainCache;
      case TableAmbience.aliasName:
        return this.ambienceCache;
      case FloorPicture.aliasName:
        return this.floorPictureCache;
      case TextNote.aliasName:
        return this.textNoteCache;
      case DiceSymbol.aliasName:
        return this.diceSymbolCache;
      case Coin.aliasName:
        return this.coinCache;
      default:
        return null;
    }
  }

  private refreshCache(aliasName: string) {
    const cache = this.findCache(aliasName);
    if (cache) cache.refresh();
  }

  /**
   * Reads again the pieces out on the table, those waiting on a bench among them, which stand on the
   * table in view or not as the bench does: set to stand on every table or not, held by another table.
   */
  private refreshWaiting(): void {
    this.refreshCache(GameCharacter.aliasName);
    this.objectChange.notifyCollectionChanged(GameCharacter.aliasName);
  }

  /** Reads again what may follow a piece, which is on the table or off it as the piece is. */
  private refreshCarried(): void {
    for (const aliasName of CARRIED_ALIASES) {
      this.refreshCache(aliasName);
      this.objectChange.notifyCollectionChanged(aliasName);
    }
  }

  private refreshCacheAll() {
    this.characterCache.refresh();
    this.cardCache.refresh();
    this.cardStackCache.refresh();
    this.tableMaskCache.refresh();
    this.rangeCache.refresh();
    this.lightSourceCache.refresh();
    this.whiteBoardCache.refresh();
    this.terrainCache.refresh();
    this.ambienceCache.refresh();
    this.floorPictureCache.refresh();
    this.textNoteCache.refresh();
    this.diceSymbolCache.refresh();
    this.coinCache.refresh();
    this.clearMap();
  }

  private shouldRefreshCache(object: TabletopObject): boolean {
    return (
      this.locationMap.get(object.identifier) !== object.location.name ||
      this.surfaceMap.get(object.identifier) !== surfaceKeyOf(object) ||
      this.benchMap.get(object.identifier) !== benchMarkOf(object) ||
      this.parentMap.get(object.identifier) !== object.parentId
    );
  }

  private updateMap(object: TabletopObject) {
    this.locationMap.set(object.identifier, object.location.name);
    this.surfaceMap.set(object.identifier, surfaceKeyOf(object));
    this.benchMap.set(object.identifier, benchMarkOf(object));
    this.parentMap.set(object.identifier, object.parentId);
  }

  private clearMap() {
    this.locationMap.clear();
    this.surfaceMap.clear();
    this.benchMap.clear();
    this.parentMap.clear();
  }

  private placeToTabletop(gameObject: TabletopObject) {
    switch (gameObject.aliasName) {
      case GameTableMask.aliasName:
        if (gameObject instanceof GameTableMask) gameObject.isLock = false;
      // falls through
      case Terrain.aliasName:
        if (gameObject instanceof Terrain) gameObject.isLocked = false;
      // falls through
      case LightSource.aliasName:
        if (gameObject instanceof LightSource) gameObject.isLock = false;
      // falls through
      case TableAmbience.aliasName:
        if (gameObject instanceof TableAmbience) gameObject.isLock = false;
      // falls through
      case FloorPicture.aliasName:
        if (gameObject instanceof FloorPicture) gameObject.isLock = false;
        if (!this.tableSelecter || !this.tableSelecter.viewTable) return;
        this.tableSelecter.viewTable.appendChild(gameObject);
        break;
      default:
        gameObject.setLocation('table');
        break;
    }
  }
}

/** What of a thing moves it on or off the table in view for waiting on a bench, or for being one. */
function benchMarkOf(object: TabletopObject): string {
  if (!(object instanceof WhiteBoard)) return benchIdOf(object);
  return `${isMastersBench(object) ? 'master' : ''}${object.standsOnEveryTable ? ' every table' : ''}`;
}

class TabletopCache<T extends TabletopObject> {
  private needsRefresh: boolean = true;

  private _objects: T[] = [];
  get objects(): T[] {
    if (this.needsRefresh) {
      this._objects = this.refreshCollector();
      this._objects = this._objects ? this._objects : [];
      this.needsRefresh = false;
    }
    return this._objects;
  }

  constructor(readonly refreshCollector: () => T[]) {}

  refresh() {
    this.needsRefresh = true;
  }
}
