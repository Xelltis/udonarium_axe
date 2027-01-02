import { computed, DestroyRef, effect, inject, Injectable, untracked } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ProtocolMarksService } from '@axe/application/sync/protocol-marks.service';
import { HeldPieceService } from '@axe/application/tabletop/held-piece.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { RoomRulesService } from '@axe/application/tabletop/room-rules.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnHooksService } from '@axe/application/turn/turn-hooks.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { debounce } from '@axe/core/util/debounce';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Party } from '@axe/domain/party/party';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { runsProtocol } from '@axe/domain/peer/protocol-marks';
import { CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { sheetNumberOf } from '@axe/domain/tabletop/move/move-cells';
import { moveGridOf, squarePxOf } from '@axe/domain/tabletop/move/move-grid';
import { MoveKind, moveKindNamed, parseMoveKinds } from '@axe/domain/tabletop/move/move-kind';
import {
  pieceCentreOf,
  pieceCentreOffsetPx,
  pieceCornerOn,
  pieceWidthPx,
} from '@axe/domain/tabletop/move/piece-on-grid';
import { frontRidersOf } from '@axe/domain/tabletop/ride/ride-rules';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { standsInPlay } from '@axe/domain/tabletop/tabletop-object';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { EngagementZone, zonesOn } from '@axe/domain/tabletop/zone/engagement-zone';
import { gatheredSpots, steppedOut } from '@axe/domain/tabletop/zone/zone-arrange';
import { ZonePoint } from '@axe/domain/tabletop/zone/zone-geometry';
import {
  mayMoveByZones,
  metresPerCell,
  snapOn,
  snapshotAround,
  ZoneInterrupters,
  zoneInterrupters,
  ZoneMoveLimits,
  zoneMoveLimits,
  zoneMoveOutcome,
  ZoneMoveStart,
  ZoneReachTerms,
  zoneReachTerms,
  ZoneSnapshot,
  ZoneTable,
} from '@axe/domain/tabletop/zone/zone-queries';
import { DEFAULT_ZONE_RULES, ZoneArrange, ZoneRules } from '@axe/domain/tabletop/zone/zone-rules';
import { sideOfPiece } from '@axe/domain/tabletop/zone/zone-sides';
import {
  hasZoneWrites,
  ZoneEntry,
  ZonePieceInput,
  ZoneState,
  zoneStateOf,
  ZoneView,
  ZoneWrites,
} from '@axe/domain/tabletop/zone/zone-state';
import { ZoneWatch } from '@axe/domain/tabletop/zone/zone-watch';

/** How long after a change the peer that keeps zones in order waits before writing what followed. */
const TIDY_DELAY_MS = 500;

/**
 * How long that peer leaves a piece that moved into a zone out of it: the hand carrying it may be
 * another peer's, resting on its way through, and that peer writes where it was put down itself.
 */
const IN_HAND_MS = 3000;

/** How near a token already stands to where it goes for it to be left as it is, in pixels. */
const UNMOVED_PX = 0.01;

/** No piece brought from anywhere. */
const FROM_NOWHERE: ReadonlyMap<string, ZonePoint> = new Map();

/** What a change to who is in which zone leaves to settle. */
interface ZoneChange {
  /** The zones to gather the tokens of. */
  readonly gather: readonly string[];
  /** The pieces put at a zone's centre for the while, and the middle of each token where it stood before. */
  readonly stood?: ReadonlyMap<string, ZonePoint>;
}

const NO_ZONES: ZoneState = zoneStateOf({ zones: [], pieces: [], rules: DEFAULT_ZONE_RULES, pxPerMetre: 1 });

/** What a piece's menu offers about zones. */
export interface ZoneMenuModel {
  readonly enabled: boolean;
  /** The zone the piece is in, or null. */
  readonly zone: { readonly id: string; readonly square: boolean; readonly limit: number | null } | null;
  /** The zones the piece stands in without being in them, which it may join. */
  readonly joinable: readonly string[];
  /** The enemies standing at the same point, which it may declare a fight with. */
  readonly foes: readonly { readonly id: string; readonly name: string }[];
  readonly offField: boolean;
  /** For a piece in a zone: whether it has said it will leave, and whether it may say so. */
  readonly leave: { readonly said: boolean; readonly maySay: boolean } | null;
  /** Whether some other piece is aimed at, which a line of fire can be checked against. */
  readonly aiming: boolean;
  /** Whether nobody can see the piece, whose moves nobody may stop. */
  readonly unseen: boolean;
  /** Whether the piece is down and cannot act. */
  readonly down: boolean;
  /** Whether the piece is held fast where it stands. */
  readonly held: boolean;
  /** The piece holding on to this one, or null. */
  readonly grabbedBy: { readonly id: string; readonly name: string } | null;
  /** The pieces this one holds on to. */
  readonly grabbing: readonly { readonly id: string; readonly name: string }[];
  /** The enemies at the same point this one may take hold of. */
  readonly grabbable: readonly { readonly id: string; readonly name: string }[];
}

const NO_MENU: ZoneMenuModel = {
  enabled: false,
  zone: null,
  joinable: [],
  foes: [],
  offField: false,
  leave: null,
  aiming: false,
  unseen: false,
  down: false,
  held: false,
  grabbedBy: null,
  grabbing: [],
  grabbable: [],
};

/** Where pieces stand and the sides they fight on, as the zones had them at one moment. */
export interface ZoneReading {
  /** Where a piece counts as standing: the centre of its zone, or the middle of its token. */
  pointOf(piece: GameCharacter): ZonePoint;
  /** The side a piece fights on; null where it is on none or zones are not played. */
  sideOf(piece: GameCharacter): string | null;
}

/**
 * The engagement zones on the table in view, and what is done to them.
 *
 * A zone is made by declaring a fight between two pieces standing at the same point, and joined,
 * left or taken out of by the pieces' own menus; how big it is, which zones run into one another
 * and which end is worked out from who is in them. The peer that acts writes what followed at once,
 * and one peer, a game master where there is one, writes it a moment later for changes nobody made
 * through a zone at all, such as a piece deleted or carried off.
 *
 * A room may have every piece standing in a zone be in it. That is worked out with the rest, in
 * {@link zoneStateOf}, whatever brought the piece there; all that is done here is to write it at once
 * where this peer put the piece down.
 */
@Injectable({ providedIn: 'root' })
export class EngagementZoneService {
  private readonly objectStore = inject(ObjectStore);
  private readonly roomRules = inject(RoomRulesService);
  private readonly objectChange = inject(ObjectChangeService);
  private get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }
  private readonly chat = inject(ChatMessageService);
  private readonly snackbar = inject(SnackbarService);
  private readonly vision = inject(VisionService);
  private readonly storeys = inject(StoreyViewService);
  private readonly links = inject(PieceLinksService);
  private readonly names = inject(PieceNameService);
  private readonly heldPiece = inject(HeldPieceService);
  private readonly t = inject(TRANSLATE_FN);

  /** Where the pieces and zones were last seen, kept where the room's rules turn on it. */
  private readonly watch = new ZoneWatch();

  /** The rules the room plays zones by. */
  readonly rules = computed<ZoneRules>(() => {
    this.objectChange.versionOf('Config')();
    return this.roomRules.zoneRules();
  });

  /** The zones on the table in view, worked out from who is in them. */
  private readonly current = computed<ZoneSnapshot | null>(
    () => {
      this.objectChange.versionOf('Config')();
      this.objectChange.versionOf(this.tableSelecter.identifier)();
      this.objectChange.collectionOf(GameCharacter.aliasName)();
      this.objectChange.collectionOf(EngagementZone.aliasName)();
      this.objectChange.collectionOf(Party.aliasName)();
      const table = this.tableSelecter.viewTable;
      if (table) this.objectChange.trackFieldsAndMembers(table.identifier);
      for (const zone of zonesOn(table)) this.objectChange.versionOf(zone.identifier)();
      for (const piece of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
        this.objectChange.versionOf(piece.identifier)();
      }
      for (const party of this.objectStore.getObjects<Party>(Party)) this.objectChange.versionOf(party.identifier)();
      return this.snapshot();
    },
    { equal: () => false }
  );

  readonly state = computed<ZoneState>(() => this.current()?.state ?? NO_ZONES);

  /**
   * What of the zones shapes a move, as one string: the zones, who is in and standing in each, and
   * what each piece brings to them. A reach worked out is kept while it stays the same, rather than
   * worked out again for every change to any piece, such as one to its sheet.
   */
  readonly moveShapingKey = computed<string>(() => {
    const snapshot = this.current();
    if (!snapshot) return '';
    const zones = snapshot.state.zones.map((zone) =>
      [
        zone.id,
        Math.round(zone.shape.centre.x),
        Math.round(zone.shape.centre.y),
        Math.round(zone.shape.reach),
        zone.shape.square,
        zone.limit,
        zone.occupants,
        zone.overflowing,
        zone.forming,
        zone.members.join(','),
        zone.inside.join(','),
      ].join(':')
    );
    const pieces = snapshot.pieces.map((one) => {
      const piece = this.objectStore.get<GameCharacter>(one.id);
      return [
        one.id,
        one.zone,
        one.side ?? '',
        one.count,
        one.offField,
        one.down,
        one.held,
        one.grabbedBy ?? '',
        one.ridingOn ?? '',
        one.storey ?? 1,
        piece?.zoneLeaveRound ?? '',
        piece?.unstoppableMove ?? '',
        piece?.unseen ?? '',
        piece?.stealth ?? '',
      ].join(':');
    });
    return `${zones.join('|')}#${pieces.join('|')}`;
  });

  /**
   * Made here so this seat says it keeps zones from the moment its cursor is here: the room counts on
   * the mark to keep order and to answer for its pieces when a move is stepped into, and a room with
   * no zone yet would otherwise find nobody to ask.
   */
  private readonly protocolMarks = inject(ProtocolMarksService);

  constructor() {
    const hooks = inject(TurnHooksService);
    const stopTurnEnd = hooks.onTurnEnd(() => this.confirmForming());
    const stopTurnStart = hooks.onTurnStart((identifier) => this.pullInAtTurnStart(identifier));
    effect(() => {
      const snapshot = this.current();
      if (!snapshot) return;
      untracked(() => {
        this.note(snapshot);
        if (hasZoneWrites(snapshot.state.writes) || this.watch.hasDrawnBack) this.tidySoon();
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.tidySoon.cancel();
      stopTurnEnd();
      stopTurnStart();
    });
  }

  /** Whether the room plays engagement zones at all. */
  isEnabled(): boolean {
    return this.rules().enabled;
  }

  /**
   * Whether a move is stopped by the side it runs into choosing to stop it, as the room steps into
   * moves, rather than by every zone it runs into stopping it of itself.
   */
  stopsByChoice(): boolean {
    return this.isEnabled() && this.config()?.interruptEnabled === true;
  }

  /**
   * Declares a fight between two pieces, which puts both in a zone at the second one's point.
   *
   * Where either is already in a zone, no new one is made: the other joins it. Returns the zone they
   * are in, or null where zones are not played or there is no table.
   */
  declare(attacker: GameCharacter, target: GameCharacter): EngagementZone | null {
    const world = this.tableNow();
    if (!world) return null;
    const state = this.stateNow();
    const joining = state.zoneOf(target.identifier) ?? state.zoneOf(attacker.identifier);
    const found = joining ? this.zoneById(joining.id) : null;
    const zone = found ?? new EngagementZone();
    this.act(
      () => {
        if (!found) {
          zone.initialize();
          zone.centre = world.snap(state.pointOf(target.identifier) ?? pieceCentreOf(target, world.table.gridSize));
          world.table.appendChild(zone);
        }
        for (const piece of this.links.withPartners([attacker, target])) this.putInZone(piece, zone.identifier);
        return { gather: [zone.identifier] };
      },
      encodeI18nMessage('feature.zone.chat.declared', {
        attacker: this.names.said(attacker),
        target: this.names.said(target),
      })
    );
    return zone;
  }

  /**
   * Makes a zone at a point with the pieces given brought into it, wherever they stand, as stepping into
   * a move does: forming until the turn ends where turns are being kept, and in force at once otherwise
   * or where `atOnce` says so. Null where zones are not played, or fewer than two pieces are given.
   */
  formAt(point: ZonePoint, pieces: readonly GameCharacter[], atOnce = false): EngagementZone | null {
    const world = this.tableNow();
    if (!world || pieces.length < 2) return null;
    const turn = this.turnState();
    const zone = new EngagementZone();
    const centre = world.snap(point);
    this.act(() => {
      zone.initialize();
      zone.centre = centre;
      zone.forming = !atOnce && turn && turn.phase !== 'idle' ? '1' : '';
      world.table.appendChild(zone);
      return this.broughtInto(zone.identifier, centre, pieces, world.table.gridSize);
    });
    return zone;
  }

  /**
   * Puts a piece that begins its turn standing in a zone holding more than its limit, without being
   * in it, into that zone. A piece out of the fight is left alone.
   */
  pullInAtTurnStart(identifier: string): void {
    const piece = this.objectStore.get<GameCharacter>(identifier);
    if (!(piece instanceof GameCharacter) || piece.offField === '1' || !this.mayAct(piece)) return;
    const state = this.stateNow();
    if (state.zoneOf(identifier)) return;
    const crowded = state.insideOf(identifier).find((zone) => zone.overflowing);
    if (!crowded) return;
    this.act(
      () => {
        for (const one of this.links.withPartners([piece])) {
          one.engagementZone = crowded.id;
          one.zoneLeaveRound = '';
        }
        return { gather: [crowded.id] };
      },
      encodeI18nMessage('feature.zone.chat.pulledIn', { name: this.names.said(piece) })
    );
  }

  /** Puts every zone still forming in force, as a turn ends. */
  confirmForming(): void {
    const forming = zonesOn(this.tableSelecter.viewTable).filter((zone) => zone.isForming);
    if (forming.length < 1) return;
    GameObject.batch(() => {
      for (const zone of forming) zone.forming = '';
    });
  }

  /**
   * Pulls pieces into a zone, as the zone stopping a move does: each joins it wherever it stands, along
   * with any piece holding on to it or held on to by it, and is stood in it the way the room gathers.
   */
  pullInto(zoneId: string, pieces: readonly GameCharacter[]): void {
    const zone = this.zoneById(zoneId);
    const world = this.tableNow();
    const centre = zone?.centre;
    if (!zone || !world || !centre || pieces.length < 1) return;
    this.act(() => this.broughtInto(zoneId, centre, pieces, world.table.gridSize));
  }

  /**
   * Puts a piece in a zone, its point becoming the zone's centre, along with any piece holding on to
   * it or held on to by it.
   */
  join(piece: GameCharacter, zoneId: string): void {
    if (!this.zoneById(zoneId)) return;
    this.act(() => {
      for (const one of this.links.withPartners([piece])) this.putInZone(one, zoneId);
      return { gather: [zoneId] };
    }, this.joinedNotice(piece));
  }

  /**
   * Takes a piece out of its zone, leaving its token standing where it is. Where the room has every piece
   * standing in a zone be in it, the token steps out past the edge, along with what the piece rides.
   */
  leave(piece: GameCharacter): void {
    if (piece.engagementZone.length < 1 && !this.stateNow().zoneOf(piece.identifier)) return;
    const stepsOut = this.roomRules.zoneRules().joinOnEnter;
    this.act(() => {
      const leaving = stepsOut ? this.links.rideChainOf(piece) : [piece];
      for (const one of leaving) this.putInZone(one, '');
      if (stepsOut) this.stepOut(leaving[leaving.length - 1]);
      return { gather: [] };
    }, this.leftNotice(piece));
  }

  /** Takes a piece out of the fight altogether, or puts it back in. */
  toggleOffField(piece: GameCharacter): void {
    const off = piece.offField !== '1';
    this.act(
      () => {
        piece.offField = off ? '1' : '';
        if (off) this.putInZone(piece, '');
        return { gather: [] };
      },
      encodeI18nMessage(off ? 'feature.zone.chat.offField' : 'feature.zone.chat.onField', {
        name: this.names.said(piece),
      })
    );
  }

  /** Says that nobody can see a piece, so nobody may stop its moves, or that they can again. */
  setUnseen(piece: GameCharacter, unseen: boolean): void {
    piece.unseen = unseen ? '1' : '';
    this.takeInStanding();
  }

  /**
   * Says that a piece is down and cannot act, or that it is up again. A piece that goes down in a zone
   * is out of it where it lies, and stays out once it is up until it joins again, which it does at once
   * where the room has every piece standing in a zone be in it.
   */
  setDown(piece: GameCharacter, down: boolean): void {
    const wasIn = piece.engagementZone.length > 0;
    this.act(
      () => {
        piece.downed = down ? '1' : '';
        if (down) {
          piece.engagementZone = '';
          piece.zoneLeaveRound = '';
        }
        return { gather: [] };
      },
      down && wasIn ? encodeI18nMessage('feature.zone.chat.down', { name: this.names.said(piece) }) : ''
    );
  }

  /** Says that a piece is held fast where it stands, or that it may move again. */
  setHeld(piece: GameCharacter, held: boolean): void {
    piece.heldFast = held ? '1' : '';
  }

  /** Whether a piece is a part of a body on the table, which goes where its body goes and is held by none. */
  private isPart(identifier: string): boolean {
    const piece = this.objectStore.get<GameCharacter>(identifier);
    return piece instanceof GameCharacter && this.links.bodyOf(piece) !== null;
  }

  /**
   * Has one piece take hold of another at the same point. The one held cannot move of its own will,
   * goes where the one holding it goes, and is in a zone only while the one holding it is.
   */
  grab(holder: GameCharacter, captive: GameCharacter): void {
    if (holder === captive || captive.grabbedBy === holder.identifier || this.links.bodyOf(captive)) return;
    this.act(
      () => {
        captive.grabbedBy = holder.identifier;
        this.links.standAt(captive, holder);
        return { gather: [] };
      },
      encodeI18nMessage('feature.zone.chat.grabbed', {
        holder: this.names.said(holder),
        captive: this.names.said(captive),
      })
    );
  }

  /** Lets go of a piece held on to, which stays where it is. */
  release(captive: GameCharacter): void {
    const holder = this.links.holderOf(captive);
    if (captive.grabbedBy === '') return;
    this.act(
      () => {
        captive.grabbedBy = '';
        return { gather: [] };
      },
      encodeI18nMessage('feature.zone.chat.released', {
        captive: this.names.said(captive),
        holder: holder ? this.names.said(holder) : '',
      })
    );
  }

  /**
   * Settles where a piece just put down has come to stand, by hand or at the end of a planned move: it is
   * in the zone it stands in at once, where the room has it so; and a fight is offered between it and an
   * enemy standing at the same point, where the room plays zones and the piece is in none.
   */
  offerFight(piece: GameCharacter): void {
    this.takeInStanding();
    const menu = this.menuOf(piece);
    if (!menu.enabled || menu.zone || menu.down || menu.foes.length < 1) return;
    const foe = this.objectStore.get<GameCharacter>(menu.foes[0].id);
    if (!(foe instanceof GameCharacter)) return;
    this.snackbar.show(
      this.t('feature.zone.offerFight', { name: this.names.shown(piece), foe: this.names.shown(foe) }),
      {
        action: { label: this.t('feature.zone.offerFightAction'), run: () => this.declare(piece, foe) },
      }
    );
  }

  /** Sets the most a zone may hold, or null for as many as the size table allows. */
  setLimit(zoneId: string, limit: number | null): void {
    const zone = this.zoneById(zoneId);
    if (!zone) return;
    zone.capacity = limit === null ? '' : `${Math.max(1, Math.floor(limit))}`;
  }

  /** Draws a zone as a square, or as a circle again. */
  setSquare(zoneId: string, square: boolean): void {
    const zone = this.zoneById(zoneId);
    if (!zone) return;
    this.act(() => {
      zone.shape = square ? 'square' : '';
      return { gather: [zoneId] };
    });
  }

  /** Ends a zone outright, taking every piece out of it. */
  remove(zoneId: string): void {
    const zone = this.zoneById(zoneId);
    if (!zone) return;
    GameObject.batch(() => {
      for (const piece of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
        if (piece.engagementZone === zoneId) this.putInZone(piece, '');
      }
      zone.destroy();
    });
    this.takeInStanding();
  }

  /**
   * The enemies of a piece on the field standing within reach of where it is, on the storey it is on, that this seat can see,
   * among those `fit` lets through, each with the name it is shown by.
   */
  private nearFoesOf(
    self: ZonePieceInput,
    here: ZonePoint,
    reach: number,
    snapshot: ZoneSnapshot,
    fit: (other: ZonePieceInput) => boolean
  ): { id: string; name: string }[] {
    const { state, pieces } = snapshotAround(snapshot, self.id);
    return pieces
      .filter(
        (other) =>
          other.id !== self.id && !other.offField && other.side !== null && other.side !== self.side && fit(other)
      )
      .filter((other) => {
        const there = state.pointOf(other.id);
        return there !== null && Math.hypot(there.x - here.x, there.y - here.y) <= reach;
      })
      .filter((other) => {
        const one = this.objectStore.get<GameCharacter>(other.id);
        return one instanceof GameCharacter && this.vision.isTokenVisible(one);
      })
      .map((other) => ({ id: other.id, name: this.shownNameOf(other.id) }));
  }

  /** The zones on the table in view, worked out from what is held now rather than from what was last seen. */
  stateNow(): ZoneState {
    return this.snapshot()?.state ?? NO_ZONES;
  }

  /** What a piece's menu offers about zones, worked out from what is held now. */
  menuOf(piece: GameCharacter): ZoneMenuModel {
    const snapshot = this.snapshot();
    if (!snapshot) return NO_MENU;
    const { state, pieces, world } = snapshot;
    const self = pieces.find((one) => one.id === piece.identifier);
    const own = state.zoneOf(piece.identifier);
    const zone = own ? this.zoneById(own.id) : null;
    const here = state.pointOf(piece.identifier);
    const reach = world.rules.samePointM * world.pxPerMetre + 1e-6;
    const onField = self && self.side !== null && !self.offField && here ? { self, here } : null;
    const foes = onField
      ? this.nearFoesOf(onField.self, onField.here, reach, snapshot, (other) => !other.down && !other.held)
      : [];
    const standing = own ? [] : state.insideOf(piece.identifier);
    const acting = this.mayAct(piece);
    const holder = this.links.holderOf(piece);
    const grabbable =
      onField && acting && !holder
        ? this.nearFoesOf(
            onField.self,
            onField.here,
            reach,
            snapshot,
            (other) => !this.objectStore.get<GameCharacter>(other.id)?.grabbedBy && !this.isPart(other.id)
          )
        : [];
    return {
      enabled: true,
      zone: zone ? { id: zone.identifier, square: zone.isSquare, limit: zone.limit } : null,
      joinable: acting && !holder ? standing.map((view) => view.id) : [],
      foes: own || !acting ? [] : foes,
      offField: piece.offField === '1',
      leave: own
        ? { said: piece.zoneLeaveRound !== '', maySay: !own.overflowing }
        : standing.length > 0
          ? { said: piece.zoneLeaveRound !== '', maySay: !standing.some((view) => view.overflowing) }
          : null,
      aiming: pieces.some(
        (other) => other.id !== piece.identifier && this.objectStore.get<GameCharacter>(other.id)?.targeted
      ),
      unseen: piece.unseen === '1',
      down: piece.downed === '1',
      held: piece.heldFast === '1',
      grabbedBy: holder ? { id: holder.identifier, name: this.names.shown(holder) } : null,
      grabbing: this.links
        .captivesOf(piece)
        .map((captive) => ({ id: captive.identifier, name: this.names.shown(captive) })),
      grabbable,
    };
  }

  /**
   * Puts a piece in a zone, or out of every zone with an empty identifier. Its word that it would
   * leave was given about the zone it was in, so it goes where the piece changes zones.
   */
  private putInZone(piece: GameCharacter, zoneId: string): void {
    if (piece.engagementZone !== zoneId && piece.zoneLeaveRound !== '') piece.zoneLeaveRound = '';
    piece.engagementZone = zoneId;
  }

  /** Whether a piece may act of its own will: not down, and not held fast where it stands. */
  private mayAct(piece: GameCharacter): boolean {
    return piece.downed !== '1' && piece.heldFast !== '1';
  }

  /** Whether nobody may stop a piece's move: nobody can see it, or it is making a move nobody may stop. */
  private isUnstoppable(piece: GameCharacter): boolean {
    return this.isUnseen(piece) || piece.unstoppableMove === '1';
  }

  /**
   * Whether nobody can see a piece, as the rules read it: marked so by hand, or in stealth where the
   * room counts stealth as that.
   */
  private isUnseen(piece: GameCharacter): boolean {
    return piece.unseen === '1' || (piece.stealth === '1' && this.rules().stealthUnseen);
  }

  /** The kinds of move the room plays, the plain kind alone where it names none. */
  moveKinds(): MoveKind[] {
    return parseMoveKinds(this.config()?.moveKinds ?? '');
  }

  /** Says that a piece in a zone will leave it, which it may do on a move in a later round. */
  prepareLeave(piece: GameCharacter): void {
    const turn = this.turnState();
    piece.zoneLeaveRound = turn && turn.phase !== 'idle' ? `${turn.round}` : '0';
    this.chat.sendSystemNotice(
      'movement',
      encodeI18nMessage('feature.zone.chat.prepareLeave', { name: this.names.said(piece) })
    );
  }

  /** Takes back a piece's word that it will leave its zone. */
  cancelLeave(piece: GameCharacter): void {
    piece.zoneLeaveRound = '';
  }

  /**
   * What zones make of a move by a kind, as the zones themselves: where it starts, whether it may be
   * made at all, which zones it may not enter, which end it on walking in, and which end it on
   * walking out. Null where zones say nothing about this piece.
   */
  moveLimitsFor(piece: GameCharacter, kindName: string): ZoneMoveLimits | null {
    const snapshot = this.snapshot();
    return snapshot ? zoneMoveLimits(snapshot, piece.identifier, kindName) : null;
  }

  /**
   * What zones make of a move by a kind on a grid: where it starts, whether it may be made at all,
   * what it may not enter and where it ends. Null where zones say nothing about this piece.
   */
  reachTermsFor(piece: GameCharacter, grid: CellGrid, kindName: string): ZoneReachTerms | null {
    const limits = this.moveLimitsFor(piece, kindName);
    return limits ? zoneReachTerms(limits, grid) : null;
  }

  /**
   * Who could stop a move by this piece, by a kind of move.
   *
   * Outside every zone, any piece on another side that is in no zone, stands in none, is on the
   * field and may act. Every zone the piece is not in that would hold it, as the sides in it count
   * against the piece: walking into one, or out of one it stands in without having said it would
   * leave; any piece of another side in such a zone may stop it there. And any piece of another side
   * standing in such a zone without being in it, that may act, within its own reach inside the zone.
   * Null where zones say nothing about this piece.
   */
  interruptersOf(mover: GameCharacter, kindName = ''): ZoneInterrupters | null {
    const snapshot = this.snapshot();
    return snapshot ? zoneInterrupters(snapshot, mover.identifier, kindName) : null;
  }

  /**
   * Where a piece counts as standing for what reaches it: the centre of its zone where it is in one,
   * and the middle of its token otherwise.
   */
  pointOf(piece: GameCharacter): ZonePoint {
    return this.reading().pointOf(piece);
  }

  /**
   * Where pieces stand and the sides they fight on, read from the zones as they are now, once: for
   * asking it of many pieces at a time, which asking piece by piece would work the zones out for again
   * every time.
   */
  reading(): ZoneReading {
    const snapshot = this.snapshot();
    const gridSize = this.tableSelecter.viewTable?.gridSize ?? 50;
    const sides = new Map(snapshot?.pieces.map((one) => [one.id, one.side]) ?? []);
    return {
      pointOf: (piece) => snapshot?.state.pointOf(piece.identifier) ?? pieceCentreOf(piece, gridSize),
      sideOf: (piece) => sides.get(piece.identifier) ?? null,
    };
  }

  /** The side a piece fights on, as zones tell sides apart; null where it is on none or zones are not played. */
  sideOf(piece: GameCharacter): string | null {
    return this.reading().sideOf(piece);
  }

  /** Whether a piece may move at all by a kind, as far as zones say. */
  mayMove(piece: GameCharacter, kindName: string): boolean {
    return mayMoveByZones(this.snapshot(), piece.identifier, kindName);
  }

  /** The names of the room's kinds of move zones let a piece go by, worked out from the zones once. */
  kindsAllowed(piece: GameCharacter): Set<string> {
    const snapshot = this.snapshot();
    return new Set(
      this.moveKinds()
        .filter((kind) => mayMoveByZones(snapshot, piece.identifier, kind.name))
        .map((kind) => kind.name)
    );
  }

  /**
   * The kind a piece moves by: the one asked for where zones let it go by that kind, and otherwise
   * the first of the room's kinds they do let it go by, as a piece in an overflowing zone may leave
   * only by one. Null where zones hold it whatever kind it moves by.
   */
  kindFor(piece: GameCharacter, kindName: string): string | null {
    const kinds = this.moveKinds();
    const asked = moveKindNamed(kinds, kindName).name;
    const snapshot = this.snapshot();
    if (mayMoveByZones(snapshot, piece.identifier, asked)) return asked;
    return (
      kinds.find((kind) => kind.name !== asked && mayMoveByZones(snapshot, piece.identifier, kind.name))?.name ?? null
    );
  }

  /** Where a piece stands among the zones as a move by a kind begins. */
  startOfMove(piece: GameCharacter, kindName = ''): ZoneMoveStart {
    const state = this.stateNow();
    return {
      zone: state.zoneOf(piece.identifier)?.id ?? '',
      inside: state.insideOf(piece.identifier).map((zone) => zone.id),
      kind: kindName,
    };
  }

  /**
   * Settles what a move did among the zones: a piece that walked out of its zone has left it. Where
   * zones stop moves of themselves, a piece held walking out of a zone it stood in, or walking into
   * one that holds it, is pulled into that zone and joins it; where the side a move runs into chooses,
   * that was settled before the piece walked. What the move did is judged by the zones as they were
   * without the piece, before it counts as in one by standing there.
   */
  afterMove(piece: GameCharacter, start: ZoneMoveStart): void {
    const unstoppable = this.isUnstoppable(piece);
    if (piece.unstoppableMove !== '') piece.unstoppableMove = '';
    const snapshot = this.snapshot(false);
    if (!snapshot) return;
    const gridSize = snapshot.world.table.gridSize;
    const outcome = zoneMoveOutcome(snapshot, piece.identifier, start, pieceCentreOf(piece, gridSize), unstoppable);
    if (outcome.kind === 'left') {
      this.act(() => {
        piece.engagementZone = '';
        piece.zoneLeaveRound = '';
        return { gather: [] };
      }, this.leftNotice(piece));
    } else if (outcome.kind === 'forgetLeave') {
      piece.zoneLeaveRound = '';
    } else if (outcome.kind === 'held') {
      const { id, shape } = outcome.zone;
      this.act(
        () => this.broughtInto(id, shape.centre, [piece], gridSize),
        encodeI18nMessage('feature.zone.chat.held', { name: this.names.said(piece) })
      );
    }
  }

  /** The name a piece is shown by on this reader's screen, found by its identifier; empty where it is gone. */
  private shownNameOf(identifier: string): string {
    const piece = this.objectStore.get<GameCharacter>(identifier);
    return piece ? this.names.shown(piece) : '';
  }

  private turnState(): TurnState | null {
    return this.objectStore.get<TurnState>('TurnState');
  }

  /**
   * The zones as they are held now; without those in one by standing in it alone where `takesIn` is
   * false, whatever the room has.
   */
  snapshot(takesIn = true): ZoneSnapshot | null {
    const world = this.tableNow();
    if (!world) return null;
    const parties = this.objectStore
      .getObjects<Party>(Party)
      .map((party) => ({ identifier: party.identifier, alliedWith: party.alliedWith }));
    const roomRules = this.roomRules.rulesFor(world.table);
    const sideOf = sideOfPiece(roomRules.hostilityBy, parties);
    const gridSize = world.table.gridSize;
    const onFloor = this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter((piece) => piece.isVisibleOnTable && standsInPlay(piece));
    // A part goes with its body as one riding goes with its mount.
    const mounts = new Map(onFloor.map((piece) => [piece.identifier, this.links.bondOf(piece).ridingOn ?? '']));
    const pieces: ZonePieceInput[] = onFloor.map((piece) => {
      const point = pieceCentreOf(piece, gridSize);
      // One riding goes by what it rides, however high it sits.
      const storey = this.storeys.storeyOf(this.links.anchorOf(piece));
      return {
        id: piece.identifier,
        ...(storey > 1 ? { storey } : {}),
        point,
        zone: piece.engagementZone,
        offField: piece.offField === '1',
        count: this.countOf(piece, world.rules),
        side: sideOf(piece),
        down: piece.downed === '1',
        held: piece.heldFast === '1',
        grabbedBy: this.links.holderOf(piece)?.identifier ?? '',
        ridingOn: mounts.get(piece.identifier) ?? '',
        unseen: this.isUnseen(piece),
        stayed: world.rules.arrange !== 'ring' && this.watch.stayed(piece.identifier, piece.engagementZone, point),
      };
    });
    const front = frontRidersOf(
      onFloor.map((piece) => ({
        id: piece.identifier,
        ridingOn: mounts.get(piece.identifier) ?? '',
        rideSeat: piece.rideSeat,
        mountable: piece.mountable === '1',
      }))
    );
    const riders = new Set(front.values());
    const carried = new Set(
      onFloor
        .filter((piece) => mounts.get(piece.identifier) !== '' && !riders.has(piece.identifier))
        .map((piece) => piece.identifier)
    );
    const zones = zonesOn(world.table).map((zone) => ({
      id: zone.identifier,
      centre: zone.centre,
      limit: zone.limit,
      square: zone.isSquare,
      forming: zone.isForming,
    }));
    const rules = takesIn ? world.rules : { ...world.rules, joinOnEnter: false };
    const state = zoneStateOf({ zones, pieces, rules, pxPerMetre: world.pxPerMetre, snap: world.snap });
    const turn = this.turnState();
    return {
      world,
      pieces,
      state,
      front,
      carried,
      leaveRounds: new Map(
        onFloor.filter((piece) => piece.zoneLeaveRound !== '').map((piece) => [piece.identifier, piece.zoneLeaveRound])
      ),
      unseen: new Set(onFloor.filter((piece) => this.isUnseen(piece)).map((piece) => piece.identifier)),
      unstoppable: new Set(onFloor.filter((piece) => this.isUnstoppable(piece)).map((piece) => piece.identifier)),
      turn: { round: turn?.round ?? 0, roundsKept: !!turn && turn.phase !== 'idle' },
      stopsByChoice: this.config()?.interruptEnabled === true,
    };
  }

  /** How many pixels make a metre on the table in view, or null where there is no table. */
  pxPerMetre(): number | null {
    return this.tableNow()?.pxPerMetre ?? null;
  }

  private countOf(piece: GameCharacter, rules: ZoneRules): number {
    if (rules.countField.length < 1) return 1;
    const counted = sheetNumberOf(piece, rules.countField);
    return counted !== null && counted >= 1 ? Math.floor(counted) : 1;
  }

  /**
   * Makes a change to who is in which zone and writes what followed from it, all at once for the room,
   * then says it in chat, and who was taken in by standing where a zone now is.
   */
  private act(change: () => ZoneChange, notice = ''): void {
    const before = this.snapshot();
    if (before) this.note(before);
    const entries = GameObject.batch(() => this.settle(change()));
    if (notice) this.chat.sendSystemNotice('movement', notice);
    this.sayEntries(entries);
  }

  /**
   * Writes at once that whoever stands in a zone is in it, where the room has it so and somebody stands in
   * one without saying so yet.
   */
  private takeInStanding(): void {
    if (!this.roomRules.zoneRules().joinOnEnter || this.stateNow().entries.length < 1) return;
    this.act(() => ({ gather: [] }));
  }

  /**
   * Writes what followed from a change made here, and gathers the tokens of the zones named, of any zone
   * that moved, and of any that took somebody in; answers who was taken in. Where the room leaves tokens
   * as they stand or in columns, those left outside a zone that drew back are brought in to its edge, so
   * they are not taken for carried out of it.
   */
  private settle({ gather, stood = FROM_NOWHERE }: ZoneChange): readonly ZoneEntry[] {
    const reckoned = this.snapshot();
    if (!reckoned) return [];
    this.note(reckoned);
    const { writes, entries } = reckoned.state;
    this.write(writes);
    const settled = this.snapshot()!;
    const moved = writes.updateZones.map((update) => update.id);
    const entered = [...entries.map((entry) => entry.id), ...stood.keys()].map((id) => settled.state.zoneOf(id)?.id);
    this.gather(settled, new Set([...gather, ...moved, ...entered]), stood);
    const after = this.snapshot();
    if (after) this.note(after);
    return entries;
  }

  /** Writes what followed from changes nobody made through a zone, where this is the peer that does. */
  private readonly tidySoon = debounce(() => {
    if (!this.keepsOrder()) {
      this.watch.takeDrawnBack();
      return;
    }
    if (this.mayBeInHand(this.stateNow().entries)) {
      this.tidySoon();
      return;
    }
    this.sayEntries(GameObject.batch(() => this.settle({ gather: [] })));
  }, TIDY_DELAY_MS);

  /** Whether a hand may still be carrying one of the pieces standing in a zone: this seat's, or another's. */
  private mayBeInHand(entries: readonly ZoneEntry[]): boolean {
    const inHand = this.heldPiece.held()?.identifier;
    const since = Date.now() - IN_HAND_MS;
    return entries.some((entry) => entry.id === inHand || this.watch.movedSince(entry.id, since));
  }

  /** Takes in where the pieces and zones are now, where the room's rules turn on where they were. */
  private note({ world, pieces, state }: ZoneSnapshot): void {
    if (world.rules.joinOnEnter || world.rules.arrange !== 'ring') this.watch.note(pieces, state, Date.now());
  }

  /**
   * Says in chat who was taken into a zone by standing in it, and who left another for it. One that went in
   * with the piece it is bound to goes unsaid, as when that one joins from its menu.
   */
  private sayEntries(entries: readonly ZoneEntry[]): void {
    for (const entry of entries) {
      const piece = this.objectStore.get<GameCharacter>(entry.id);
      if (entry.bound || !(piece instanceof GameCharacter)) continue;
      if (entry.from) this.chat.sendSystemNotice('movement', this.leftNotice(piece));
      this.chat.sendSystemNotice('movement', this.joinedNotice(piece));
    }
  }

  private joinedNotice(piece: GameCharacter): string {
    return encodeI18nMessage('feature.zone.chat.joined', { name: this.names.said(piece) });
  }

  private leftNotice(piece: GameCharacter): string {
    return encodeI18nMessage('feature.zone.chat.left', { name: this.names.said(piece) });
  }

  /**
   * Whether this peer is the one that writes what followed from changes nobody made through a zone.
   *
   * The game master with the lowest peer identifier, or the lowest of all where there is no game
   * master, among the peers whose version keeps zones in order the way this one does.
   */
  private keepsOrder(): boolean {
    const mine = PeerCursor.myCursor;
    if (!mine) return false;
    const able = this.objectStore
      .getObjects<PeerCursor>(PeerCursor)
      .filter((cursor) => runsProtocol(cursor, 'zoneProtocol') && cursor.peerId.length > 0);
    const masters = able.filter((cursor) => cursor.isGameMaster);
    const pool = (masters.length > 0 ? masters : able).sort((a, b) => (a.peerId < b.peerId ? -1 : 1));
    return pool.length < 1 || pool[0] === mine;
  }

  private write(writes: ZoneWrites): void {
    if (!hasZoneWrites(writes)) return;
    GameObject.batch(() => {
      for (const change of writes.setPieceZones) {
        const piece = this.objectStore.get<GameCharacter>(change.id);
        if (piece instanceof GameCharacter) this.putInZone(piece, change.zone);
      }
      for (const update of writes.updateZones) {
        const zone = this.zoneById(update.id);
        if (!zone) continue;
        zone.centre = update.centre;
        zone.forming = update.forming ? '1' : '';
        zone.capacity = update.limit === null ? '' : `${update.limit}`;
      }
      for (const id of writes.removeZones) this.zoneById(id)?.destroy();
    });
  }

  /**
   * Puts pieces, and those bound together with them, in a zone and at its centre, wherever they stood, so
   * that none is taken for carried out of it before the zone is gathered; answers where each stood, which
   * is where the gathering has it come from.
   */
  private broughtInto(
    zoneId: string,
    centre: ZonePoint,
    pieces: readonly GameCharacter[],
    gridSize: number
  ): ZoneChange {
    const stood = new Map<string, ZonePoint>();
    for (const piece of this.links.withPartners(pieces)) {
      stood.set(piece.identifier, pieceCentreOf(piece, gridSize));
      piece.engagementZone = zoneId;
      piece.zoneLeaveRound = '';
      this.standOn(piece, centre, gridSize);
    }
    return { gather: [zoneId], stood };
  }

  /**
   * Stands the tokens of each zone named the way the room gathers them, and puts back a piece brought in
   * that is in no zone after all. A zone that drew back without being named has its tokens outside brought
   * in to the edge, unless the room gathers in a ring.
   */
  private gather(snapshot: ZoneSnapshot, named: ReadonlySet<string | undefined>, stood: ZoneChange['stood']): void {
    const { arrange } = snapshot.world.rules;
    const { gridSize } = snapshot.world.table;
    const drawnBack = new Set(this.watch.takeDrawnBack());
    GameObject.batch(() => {
      for (const view of snapshot.state.zones) {
        if (named.has(view.id)) this.gatherOne(view, arrange, snapshot, stood);
        else if (arrange !== 'ring' && drawnBack.has(view.id)) this.gatherOne(view, 'none', snapshot, stood);
      }
      for (const [id, point] of stood ?? []) {
        const piece = this.objectStore.get<GameCharacter>(id);
        if (piece instanceof GameCharacter && !snapshot.state.zoneOf(id)) this.standOn(piece, point, gridSize);
      }
    });
  }

  /** Stands a zone's tokens where {@link gatheredSpots} has them, each coming from where it stood. */
  private gatherOne(
    view: ZoneView,
    arrange: ZoneArrange,
    { world, pieces }: ZoneSnapshot,
    stood: ZoneChange['stood']
  ): void {
    const { gridSize } = world.table;
    const sides = new Map(pieces.map((piece) => [piece.id, piece.side ?? '']));
    const members = view.members
      .map((id) => this.objectStore.get<GameCharacter>(id))
      .filter((piece): piece is GameCharacter => piece instanceof GameCharacter);
    const spots = gatheredSpots(
      arrange,
      view.shape,
      members.map((piece) => ({
        ...this.links.bondOf(piece),
        point: stood?.get(piece.identifier) ?? pieceCentreOf(piece, gridSize),
        widthPx: pieceWidthPx(piece, gridSize),
        side: sides.get(piece.identifier) ?? '',
      })),
      gridSize
    );
    for (const piece of members) {
      const spot = spots.get(piece.identifier);
      if (spot) this.standOn(piece, spot, gridSize);
    }
  }

  /** Puts the middle of a piece's token on a point, and leaves one that stands there already untouched. */
  private standOn(piece: GameCharacter, point: ZonePoint, gridSize: number): void {
    const half = pieceCentreOffsetPx(piece, gridSize);
    const x = point.x - half;
    const y = point.y - half;
    if (Math.abs(piece.location.x - x) < UNMOVED_PX && Math.abs(piece.location.y - y) < UNMOVED_PX) return;
    piece.location.x = x;
    piece.location.y = y;
    piece.update();
  }

  /**
   * Steps a piece that is out of its zone, but whose token still stands in one, out past the edge, along
   * with what goes where it goes.
   */
  private stepOut(piece: GameCharacter): void {
    const snapshot = this.snapshot(false);
    const standingIn = snapshot?.state.insideOf(piece.identifier)[0];
    if (!snapshot || !standingIn) return;
    const { table } = snapshot.world;
    const spot = steppedOut(
      standingIn.shape,
      snapshot.state.zones.map((zone) => zone.shape),
      pieceCentreOf(piece, table.gridSize),
      pieceWidthPx(piece, table.gridSize),
      (point) => standingPointOn(table, piece, point)
    );
    this.standOn(piece, spot, table.gridSize);
    this.links.carryBound(piece);
  }

  private tableNow(): ZoneTable | null {
    const rules = this.roomRules.zoneRules();
    if (!rules.enabled) return null;
    const table = this.tableSelecter.viewTable;
    if (!table) return null;
    const roomRules = this.roomRules.rulesFor(table);
    return { table, rules, pxPerMetre: squarePxOf(table) / metresPerCell(roomRules), snap: snapOn(table) };
  }

  private zoneById(id: string): EngagementZone | null {
    const zone = this.objectStore.get<EngagementZone>(id);
    return zone instanceof EngagementZone ? zone : null;
  }

  private config(): Config | null {
    return this.objectStore.get<Config>('Config');
  }
}

/**
 * Where the middle of a piece goes for it to stand at a point of a table: on the cell there, where the
 * table puts pieces on its grid. Null off the table.
 */
function standingPointOn(table: GameTable, piece: GameCharacter, point: ZonePoint): ZonePoint | null {
  const { gridSize } = table;
  if (point.x < 0 || point.y < 0 || point.x > table.width * gridSize || point.y > table.height * gridSize) return null;
  if (table.gridType === GridType.NONE || !table.gridSnap) return point;
  const grid = moveGridOf(table);
  const cell = cellIndexAt(grid, point.x, point.y);
  if (cell < 0) return null;
  const corner = pieceCornerOn(grid, piece, gridSize, cell);
  const half = pieceCentreOffsetPx(piece, gridSize);
  return { x: corner.x + half, y: corner.y + half };
}
