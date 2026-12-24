import { computed, DestroyRef, inject, Injectable } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ProtocolMarksService } from '@axe/application/sync/protocol-marks.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { TriggerFireService } from '@axe/application/tabletop/trigger-fire.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnHooksService } from '@axe/application/turn/turn-hooks.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { Logger } from '@axe/core/logging/logger';
import { ObjectStore } from '@axe/core/sync/object-store';
import { sameList } from '@axe/core/util/same-list';
import { AWAY_LOCATION } from '@axe/domain/adventure/away-things';
import { ExpiredBuffEntry, formatExpiredBuffs } from '@axe/domain/character/buff-expiry';
import { BuffSnapshotEntry } from '@axe/domain/character/buff-manager';
import { BuffTiming, BuffTurnActor } from '@axe/domain/character/buff-timing';
import { GameCharacter } from '@axe/domain/character/game-character';
import { SAID_HIDDEN_NAME } from '@axe/domain/character/hidden-name';
import { Party } from '@axe/domain/party/party';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { canRoleEdit } from '@axe/domain/peer/peer-role';
import { TriggerMoment } from '@axe/domain/tabletop/trigger-event';
import {
  changedBuffs,
  noteRanOut,
  parseTurnHistory,
  readTurnOpening,
  stringifyTurnHistory,
  TurnOpening,
  TurnStep,
  writeTurnOpening,
} from '@axe/domain/tabletop/turn-history';
import {
  roundActOut,
  roundAdvance,
  roundCloseInPassing,
  roundEndTurn,
  roundGiveTurn,
  roundHold,
  roundInterrupt,
  roundNext,
  roundReset,
  roundSide,
  roundTakeAgain,
  roundUnact,
  TurnAnnouncement,
  TurnEffect,
  TurnLive,
  TurnOutcome,
  TurnSnapshot,
  TurnTable,
} from '@axe/domain/tabletop/turn-machine';
import { FactionPhaseMode, TurnOrderMode } from '@axe/domain/tabletop/turn-order-mode';
import { comingTurns, QueuedTurn } from '@axe/domain/tabletop/turn-queue';
import {
  buildTurnRoster,
  mayActOutTurn,
  mayHoldTurn,
  mayInterruptTurn,
  mayUnactTurn,
  TurnRoster,
} from '@axe/domain/tabletop/turn-roster';
import { describeSide, normalizeFactionOrder, SideGroup, sideOfPiece } from '@axe/domain/tabletop/turn-side';
import { readTurnHolding, TurnHolding, TurnPhase, TurnState, writeTurnHolding } from '@axe/domain/tabletop/turn-state';

/** How many of the pieces still waiting are named before the rest are counted. */
const UNACTED_NAMES_SHOWN = 8;

/** Where the round stands, read in one go for drawing it. */
export interface TurnProgress {
  /** The round being played, which is 0 before the first has begun. */
  readonly round: number;
  /** Where in the round the table is. */
  readonly phase: TurnPhase;
  /** The piece whose turn it is, or empty when nobody is up. */
  readonly currentIdentifier: string;
  /** Who has had their turn this round. */
  readonly acted: ReadonlySet<string>;
  /** The pieces waiting to step in this round. */
  readonly held: ReadonlySet<string>;
  /** Whether the round can be put back a step. */
  readonly canUndo: boolean;
  /** Whether buffs count down as turns and rounds pass. */
  readonly buffDecay: boolean;
}

/**
 * The round as the room plays it: who is up, who has had their turn, and the presses that move it on.
 *
 * What a press does is worked out by the round's state machine in the domain. This service hands it
 * the round and the table as they stand, then writes what it decided and does what it asked for in
 * the order it asked: the chat's announcements, the buffs running out, the ground going off and the
 * hooks that wait on a turn. Each press is recorded so it can be undone.
 */
@Injectable({ providedIn: 'root' })
export class TurnOrderService {
  private readonly triggerFire = inject(TriggerFireService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly inventory = inject(GameObjectInventoryService);
  private readonly confirm = inject(ConfirmService);
  private readonly chat = inject(ChatMessageService);
  private readonly selection = inject(SelectionSignalService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly vision = inject(VisionService);
  private readonly names = inject(PieceNameService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly hooks = inject(TurnHooksService);
  private readonly history = inject(TableHistoryService);
  private readonly t = inject(TRANSLATE_FN);
  /** Made here so this seat's mark of the turns it runs is said before any round is pressed. */
  private readonly protocolMarks = inject(ProtocolMarksService);

  /** What the turn opened in this press counted down, written down as it goes for a wait to give back. */
  private opening: TurnOpening | null = null;
  /**
   * What the step under way has seen run out of the buffs that leave their status moved, by piece
   * and then by name, with how far each stood moved in all as it went; none outside a step.
   */
  private ranOut: Map<string, Map<string, number>> | null = null;

  constructor() {
    this.objectChange.onObjectChangedForIdentifier(
      'TurnState',
      () => {
        const id = this.currentIdentifier;
        if (id) this.selection.highlightObject(id);
      },
      this.destroyRef
    );
  }

  private get turnState(): TurnState {
    return TurnState.instance;
  }

  private get config(): Config {
    return Config.instance;
  }

  /** Whether the room takes turns piece by piece or side by side. */
  get turnOrderMode(): TurnOrderMode {
    return this.config.turnOrderMode;
  }

  /**
   * How a side gets through its phase when turns go side by side.
   *
   * In `initiative` the turn goes to the side's first waiting piece as the phase opens; in `free`
   * nobody is up until one is picked.
   */
  get factionPhaseMode(): FactionPhaseMode {
    return this.config.factionPhaseMode;
  }

  /**
   * The side whose phase it is, worked out afresh rather than taken as written.
   *
   * A party taken away in the middle of a fight would otherwise leave the round standing on
   * a side no piece is on, with nobody to hand the turn to and no way out of it.
   */
  get currentSide(): string {
    if (this.turnOrderMode !== 'faction') return '';
    return roundSide(this.snapshot(), this.turnTable());
  }

  /** The sides the round goes round, each with the pieces on it. Empty unless it is taken side by side. */
  orderedSides(includeHidden = false): readonly SideGroup<GameCharacter>[] {
    return this.roster(includeHidden).sides;
  }

  /** What a side is called and the colour it is shown in. */
  sideName(side: string): string {
    return describeSide(side, this.parties(), this.t('feature.turnOrder.unassignedSide')).name;
  }

  /** The name a side goes by in a line said to the room, which each reader translates where it has none. */
  private saidSideName(side: string): string {
    return describeSide(side, this.parties(), '').name || encodeI18nMessage('feature.turnOrder.unassignedSide');
  }

  /** The colour a side is shown in, taken from the party it stands for. */
  sideColor(side: string): string {
    return describeSide(side, this.parties(), '').color;
  }

  private sideOrder(): string[] {
    return normalizeFactionOrder(this.config.factionOrder, this.parties(), {
      skipUnassigned: this.config.factionSkipUnassigned,
    });
  }

  private parties(): Party[] {
    return this.objectStore.getObjects<Party>(Party);
  }

  /** The piece whose turn it is, or empty when nobody is up. */
  get currentIdentifier(): string {
    return this.turnState.currentIdentifier;
  }

  /** The round being played, which is 0 before the first has begun. */
  get round(): number {
    return this.turnState.round;
  }

  /** Where in the round the table is: idle, starting a round, a piece acting, or ending a round. */
  get phase(): TurnPhase {
    return this.turnState.phase;
  }

  /** Whether buffs count down as turns and rounds pass. */
  get buffDecay(): boolean {
    return this.turnState.buffDecay;
  }

  /**
   * Whether the round is this reader's to move.
   *
   * The round is the table's own clock: a press of it takes turns away, runs buffs out and
   * writes the announcement everybody reads. A seat that is only watching moves none of it.
   */
  get canTakeTurns(): boolean {
    return this.rolePermission.canEditTabletop();
  }

  /**
   * Whether this reader may take the turn for a piece, as its own to play: a seat that moves the round,
   * and a piece it may handle (`RolePermissionService.canHandle`), so that a player the room keeps to
   * their own pieces takes no turn for another's or the game master's. Ending the turn of whoever is up
   * and the round's own presses are not taking one.
   */
  mayTakeTurnFor(identifier: string): boolean {
    return this.canTakeTurns && this.rolePermission.canHandle(this.objectStore.get(identifier));
  }

  /** Turns buff countdown on or off for the whole room. Does nothing for a reader who may not take turns. */
  setBuffDecay(enabled: boolean): void {
    if (!this.canTakeTurns) return;
    this.turnState.buffDecay = enabled;
  }

  /** Whether the round can be put back a step, which it can as soon as one has been taken. */
  get canUndo(): boolean {
    return parseTurnHistory(this.turnState.history).length > 0;
  }

  /** Who has had their turn this round, in the order they took it. */
  get actedIdentifiers(): readonly string[] {
    return this.turnState.actedIdentifiers;
  }

  /** Whether this piece has had its turn this round. */
  isActed(identifier: string): boolean {
    return this.turnState.actedIdentifiers.includes(identifier);
  }

  private holdingRead: { raw: unknown; holding: TurnHolding } = { raw: '', holding: readTurnHolding('') };
  private get holding(): TurnHolding {
    const raw = this.turnState.holding;
    if (raw !== this.holdingRead.raw) this.holdingRead = { raw, holding: readTurnHolding(raw) };
    return this.holdingRead.holding;
  }

  /** The pieces waiting to step in this round, in the order they began to wait. */
  get heldIdentifiers(): readonly string[] {
    return this.holding.held;
  }

  /** Whether this piece is waiting to step in. */
  isHeld(identifier: string): boolean {
    return this.holding.held.includes(identifier);
  }

  /**
   * Where the round stands, worked out again only as the round is written, for a screen to draw it
   * from without watching the room's round itself.
   */
  readonly progress = computed<TurnProgress>(() => {
    this.objectChange.versionOf('TurnState')();
    const turnState = this.turnState;
    return {
      round: turnState.round,
      phase: turnState.phase,
      currentIdentifier: turnState.currentIdentifier,
      acted: new Set(turnState.actedIdentifiers),
      held: new Set(this.holding.held),
      canUndo: this.canUndo,
      buffDecay: turnState.buffDecay,
    };
  });

  /** Whether the round is being gone round, from its first beginning until the turn order is stopped. */
  readonly isRunning = computed(() => this.progress().phase !== 'idle');

  /**
   * The turns from the one being taken on, everybody the round goes round once (see `comingTurns`), worked
   * out again as the round is written or as who it goes round, or how, changes. Nothing before the first
   * round.
   */
  readonly coming = computed<readonly QueuedTurn[]>(
    () => {
      this.progress();
      if (!this.isRunning()) return [];
      this.inventory.inventoryVersion();
      this.objectChange.versionOf('Config')();
      this.objectChange.collectionOf('party')();
      return comingTurns(this.snapshot(), this.turnTable());
    },
    { equal: (a, b) => sameList(a, b, (x, y) => x.identifier === y.identifier && x.round === y.round) }
  );

  /**
   * Whether the piece may wait to step in later: a round is under way, the round reaches it, and it
   * has neither had its turn, begun to wait already, nor had its turn stepped into, which it takes
   * up again in its own time.
   */
  mayHold(identifier: string): boolean {
    return this.canTakeTurns && mayHoldTurn(this.snapshot(), this.turnTable().order, identifier);
  }

  /**
   * Has a piece wait to step in later in the round.
   *
   * A waiting piece is passed over by the round, and has its turn once nobody else is waiting, unless
   * it steps in before. A piece whose turn it is passes the turn on without it counting as had, and
   * the turn's opening does not run again when it comes back.
   */
  hold(identifier: string): void {
    if (!this.canTakeTurns) return;
    this.press((state, table, live) => roundHold(state, table, identifier, live));
  }

  /**
   * Whether the piece may step in now, which a piece still waiting may while the round is under way
   * and still reaches it, where this reader may take the turn for it.
   */
  mayInterrupt(identifier: string): boolean {
    return this.mayTakeTurnFor(identifier) && mayInterruptTurn(this.snapshot(), this.turnTable().order, identifier);
  }

  /**
   * Has a waiting piece step in at once. The turn it steps into is not counted as had, and is taken
   * up again when the next press of the round closes the one that stepped in. Taken side by side,
   * the phase stays the side's it was: the piece steps into it rather than opening its own. Nothing
   * for a piece this reader may not take the turn for ({@link mayTakeTurnFor}).
   */
  interrupt(identifier: string): void {
    if (!this.mayTakeTurnFor(identifier)) return;
    this.press((state, table, live) => roundInterrupt(state, table, identifier, live));
  }

  /**
   * Whether this reader may have the piece take its turn and end it at once ({@link actOut}): one it may
   * take the turn for ({@link mayTakeTurnFor}), while a round is under way and reaches it, which has not
   * had its turn this round unless it is the piece up.
   */
  mayActOut(identifier: string): boolean {
    return this.mayTakeTurnFor(identifier) && mayActOutTurn(this.snapshot(), this.turnTable().order, identifier);
  }

  /**
   * Has a piece take its turn and end it at once. For the piece up this ends its turn, as
   * {@link endTurn} does; any other has its turn opened and closed while whoever is up stays up, its
   * buffs counted down at both, announced in chat and recorded so it can be undone. Nothing where
   * {@link mayActOut} says no.
   */
  actOut(identifier: string): void {
    if (!this.mayTakeTurnFor(identifier)) return;
    this.press((state, table, live) => roundActOut(state, table, identifier, live));
  }

  /**
   * Ends the turn of whoever is up and gives a piece one more in the round, though it has had its own, for the rules of
   * a game that say so. Nothing for a reader who may not take the turn for it ({@link mayTakeTurnFor}), but for one
   * that plays a fight for everybody, `trusted`.
   */
  takeAgain(identifier: string, options: { readonly trusted?: boolean } = {}): void {
    if (!options.trusted && !this.mayTakeTurnFor(identifier)) return;
    this.press((state, table, live) => roundTakeAgain(state, table, identifier, live));
  }

  /**
   * Whether this reader may mark the piece as not having had its turn this round ({@link unact}): one
   * it may take the turn for, which has had its turn while the round is under way and is not up.
   */
  mayUnact(identifier: string): boolean {
    return this.mayTakeTurnFor(identifier) && mayUnactTurn(this.snapshot(), this.turnTable().order, identifier);
  }

  /**
   * Marks a piece, with those taking their turn in its, as not having had its turn this round, for the
   * round to come to it again; announced in chat and recorded so it can be undone. What its turn counted
   * down stays: only taking the round back puts that back. Nothing where {@link mayUnact} says no.
   */
  unact(identifier: string): void {
    if (!this.mayTakeTurnFor(identifier)) return;
    this.press((state, table, live) => roundUnact(state, table, identifier, live));
  }

  /**
   * The pieces the turn goes round, in the order the inventory lists them.
   *
   * Taken side by side, the same pieces come back gathered under their sides and in the
   * order the sides are taken, so walking the list walks the round.
   */
  orderedCharacters(includeHidden = false): readonly GameCharacter[] {
    return this.roster(includeHidden).order;
  }

  /** The pieces that take their turn in this one's, as a mount and a second rider do in their front rider's. */
  companionsOf(identifier: string): readonly GameCharacter[] {
    return this.roster().companions.get(identifier) ?? [];
  }

  /** Every piece that takes its turn in another's, under the one whose turn it is. */
  companionsByCarrier(): ReadonlyMap<string, readonly GameCharacter[]> {
    return this.roster().companions;
  }

  /** The parts listed right after their body, which act in its turn, under the body (see `TurnRoster.partsAlong`). */
  partsAlongByBody(): ReadonlyMap<string, readonly GameCharacter[]> {
    return this.roster().partsAlong;
  }

  /** The companions not listed as parts along their body, under the one whose turn they take theirs in. */
  aboardByCarrier(): ReadonlyMap<string, readonly GameCharacter[]> {
    return this.roster().aboard;
  }

  /**
   * Whether somebody else in the room who may take turns runs a version that lists no part in the
   * round, so that every body's parts act in its turn, whatever it has them take. Follows the seats
   * coming and going.
   */
  readonly partTurnsHeldBack = computed(() =>
    this.protocolMarks.seatsWithout('partTurnProtocol').some((cursor) => canRoleEdit(cursor.role))
  );

  private roster(includeHidden = false): TurnRoster<GameCharacter> {
    const mode = this.turnOrderMode;
    return buildTurnRoster(this.allCharacters(), {
      mode,
      sideOrder: mode === 'faction' ? this.sideOrder() : [],
      includeHidden,
      ownPartTurns: !this.partTurnsHeldBack(),
    });
  }

  /**
   * The round's pieces and rules as the state machine reads them, for a press made now or one only
   * worked out; reading them writes nothing down.
   */
  private turnTable(): TurnTable {
    const mode = this.turnOrderMode;
    const sideOrder = mode === 'faction' ? this.sideOrder() : [];
    const companions = this.companionsByCarrier();
    const ids = (pieces: readonly GameCharacter[]) => pieces.map((piece) => piece.identifier);
    return {
      mode,
      factionPhaseMode: this.factionPhaseMode,
      order: ids(this.orderedCharacters()),
      sides: this.orderedSides().map((group) => ({ side: group.side, members: ids(group.members) })),
      companionsOf: (identifier) => ids(companions.get(identifier) ?? []),
      sideOf: (identifier) => {
        const piece = this.objectStore.get<GameCharacter>(identifier);
        return piece ? sideOfPiece(piece, sideOrder) : null;
      },
      now: Date.now(),
      givesBackOnHold: this.givesBackOnHold(),
    };
  }

  /**
   * Whether a wait gives back what its turn's opening counted down: only where every seat that may
   * take turns runs a version that counts it down again when the turn comes back.
   */
  private givesBackOnHold(): boolean {
    return this.objectStore
      .getObjects<PeerCursor>(PeerCursor)
      .filter((cursor) => cursor.peerId.length > 0 && canRoleEdit(cursor.role))
      .every((cursor) => cursor.turnProtocol === '1');
  }

  /** Where the round stands, as the state machine reads it. */
  private snapshot(): TurnSnapshot {
    const turnState = this.turnState;
    return {
      round: turnState.round,
      phase: turnState.phase,
      currentIdentifier: turnState.currentIdentifier,
      currentSide: turnState.currentSide,
      acted: turnState.actedIdentifiers,
      holding: this.holding,
      turnStart: turnState.turnStart,
      opening: readTurnOpening(turnState.turnOpening)?.identifier ?? '',
    };
  }

  /**
   * Everyone out to be played with on the table, whether or not they take a turn. One waiting on a bench
   * is not among them, and takes its place in the round again as it comes back into the scene.
   */
  private allCharacters(): GameCharacter[] {
    return this.inventory.tableInventory.tabletopObjects.filter(
      (object): object is GameCharacter => object instanceof GameCharacter && object.isOutInPlay
    );
  }

  /**
   * Everyone whose buffs the round counts down: whoever is on the table and whoever is kept in an
   * inventory, since a piece speaking from a palette carries buffs wherever it is kept. Only a
   * piece in the graveyard is out of the round, and one put away while the room is on an adventure, whose
   * rounds are none of its own.
   */
  private buffCarriers(): GameCharacter[] {
    return this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter(({ location }) => location.name !== 'graveyard' && location.name !== AWAY_LOCATION);
  }

  /**
   * Gives the turn to one piece.
   *
   * Taken side by side, this is how a piece takes its turn rather than a way of pointing at
   * one: whoever was up is closed off first and the piece named is opened, so every piece
   * gets its start and its end exactly once however freely the side moves. Nothing for a piece
   * this reader may not take the turn for ({@link mayTakeTurnFor}).
   */
  setCurrent(identifier: string): void {
    if (!this.mayTakeTurnFor(identifier)) return;
    this.press((state, table, live) => roundGiveTurn(state, table, identifier, live));
  }

  /**
   * One press of the round: begins the next round, or closes whoever is up and hands the turn on.
   *
   * Once nobody is waiting the round ends. With buff countdown on, buffs run out at each turn's
   * start and end and at the round's end. Each step is announced in the first chat tab, and each is
   * recorded so it can be undone. Does nothing for a reader who may not take turns, but for a switch
   * the master set up, which does it for whoever pressed it, `trusted`.
   */
  next(options: { readonly trusted?: boolean } = {}): void {
    if (!this.canTakeTurns && !options.trusted) return;
    this.press(roundNext);
  }

  /**
   * Ends the turn of whoever is up, as the piece's own player or a line of chat says it is done.
   *
   * Where a side moves freely through its phase the turn is not handed on, the side choosing who
   * goes next; anywhere else it is a press of the round. Does nothing for a reader who may not take
   * turns.
   */
  endTurn(): void {
    if (!this.canTakeTurns) return;
    this.press(roundEndTurn);
  }

  /**
   * Ends the turns of pieces taking theirs in the one being taken, ahead of it, as a mount's does
   * when the one riding it in front gets off: they have had their turn this round. Does nothing
   * while no turn is being taken, or for a piece that has had its turn already.
   */
  closeTurnsInPassing(identifiers: readonly string[]): void {
    this.history.quietly(() => roundCloseInPassing(this.snapshot(), this.turnTable(), identifiers, this.live));
  }

  /**
   * The piece the next press of the round would hand the turn to, worked out without pressing it:
   * empty where it would hand it to nobody, as when it opens or closes a round.
   */
  peekNextIdentifier(): string {
    if (this.turnState.phase === 'idle') return '';
    return roundNext(this.snapshot(), this.turnTable()).state.currentIdentifier;
  }

  /**
   * The pieces that have not had their turn, in the order the round would reach them.
   *
   * Only the ones it would reach: a piece kept out of the inventory is never given a turn,
   * so counting it as waiting would leave the round asking to leave behind somebody who was
   * never coming.
   */
  unactedCharacters(): GameCharacter[] {
    if (this.turnState.phase === 'idle' || this.turnState.phase === 'roundEnd') return [];
    return this.orderedCharacters().filter((piece) => !this.isActed(piece.identifier));
  }

  /**
   * Moves the round on, once whoever is still to move has been accounted for.
   *
   * A round pressed on while pieces are still waiting takes their turn away without ever
   * showing it happening, so the ones being left behind are named and the press has to be
   * made a second time. Asked not to ask, as by an AI that has weighed the waiting pieces itself
   * and has nobody at the screen to answer, it moves the round on at once. A switch the master set up
   * does so for whoever pressed it, `trusted`.
   */
  async advanceRound(options: { readonly ask?: boolean; readonly trusted?: boolean } = {}): Promise<void> {
    if (!this.canTakeTurns && !options.trusted) return;
    if (options.ask !== false && !(await this.mayLeaveTheseBehind())) return;
    this.press(roundAdvance);
  }

  private async mayLeaveTheseBehind(): Promise<boolean> {
    const waiting = this.unactedCharacters();
    if (waiting.length < 1) return true;
    const shown = waiting.slice(0, UNACTED_NAMES_SHOWN).map((piece) => this.names.shown(piece));
    if (waiting.length > shown.length) {
      shown.push(this.t('feature.turnOrder.unactedMore', { n: waiting.length - shown.length }));
    }
    return this.confirm.ask({
      title: this.t('feature.turnOrder.unactedTitle'),
      message: `${this.t('feature.turnOrder.unactedMessage')}\n\n${shown.join('\n')}`,
      okLabel: this.t('feature.turnOrder.unactedProceed'),
    });
  }

  /**
   * Takes the round back to where the one before it left off, buffs and all.
   *
   * Steps are undone until the record shows a round earlier than the one standing, so an
   * extra press of the round button costs one press to put right however many turns it ate.
   */
  retreatRound(): void {
    if (!this.canTakeTurns) return;
    const startedAt = this.turnState.round;
    const steps = parseTurnHistory(this.turnState.history);
    if (steps.length < 1) return;

    this.history.quietly(() => {
      while (steps.length > 0) {
        const step = steps.pop();
        if (!step) break;
        this.applyStep(step);
        if (step.round < startedAt) break;
      }
    });
    this.turnState.history = stringifyTurnHistory(steps);
    this.chat.sendSystemNotice(
      'round',
      encodeI18nMessage('feature.turnOrder.retreatRoundAnnounce', { n: this.turnState.round })
    );
  }

  /**
   * Takes the round back a step, buffs and all.
   *
   * What was done is undone from the record rather than worked out again: a round that ran
   * out took buffs off the sheet with it, and only what was written down before the step can
   * put those back.
   */
  prev(): void {
    if (!this.canTakeTurns) return;
    const steps = parseTurnHistory(this.turnState.history);
    const last = steps.pop();
    if (!last) return;

    this.history.quietly(() => this.applyStep(last));
    this.turnState.history = stringifyTurnHistory(steps);
    this.chat.sendSystemNotice('round', encodeI18nMessage('feature.turnOrder.undoAnnounce'));
  }

  /**
   * Takes the round back to before the first, announced in chat and recorded so it can be undone.
   *
   * Does nothing for a reader who may not take turns, but for a fight the room plays by itself, which
   * ends it for whoever runs it, `trusted`.
   */
  reset(options: { readonly trusted?: boolean } = {}): void {
    if (!this.canTakeTurns && !options.trusted) return;
    this.press(roundReset);
  }

  /**
   * The round as a press carries itself out on: each thing done at once, and the round read back
   * after whatever else may move it, so that a turn closed by the ground going off under a piece
   * stays closed.
   */
  private readonly live: TurnLive = {
    perform: (effect) => this.perform([effect]),
    read: () => this.snapshot(),
  };

  /**
   * Carries a press of the round out from where it stands, as one step of the record. Ground that
   * carries a piece off carries it once the press is done, so ground under a rider, its mount and its
   * parts all goes off where they stood before any of them is carried. What it did to the pieces is
   * taken back with the round ({@link prev}), not with what was done to the table.
   */
  private press(work: (state: TurnSnapshot, table: TurnTable, live: TurnLive) => TurnOutcome | null): void {
    this.opening = null;
    this.history.quietly(() =>
      this.triggerFire.carryingAfter(() => this.step(() => work(this.snapshot(), this.turnTable(), this.live) !== null))
    );
  }

  /**
   * Runs one step of the round and writes down what it was standing on beforehand.
   *
   * The buffs are read on either side of it and only the pieces whose own changed are kept,
   * so a press costs the record one line rather than the whole table.
   */
  private step(work: () => boolean): void {
    const turnState = this.turnState;
    const before: TurnStep = {
      round: turnState.round,
      phase: turnState.phase,
      currentIdentifier: turnState.currentIdentifier,
      currentSide: turnState.currentSide,
      acted: [...turnState.actedIdentifiers],
      holding: turnState.holding ?? '',
      buffs: [],
    };
    const buffsBefore = this.captureBuffs();
    const ranOut = new Map<string, Map<string, number>>();
    this.ranOut = ranOut;
    let worked: boolean;
    try {
      worked = work();
    } finally {
      this.ranOut = null;
    }
    if (!worked) return;

    for (const [identifier, moved] of ranOut) noteRanOut(buffsBefore.get(identifier) ?? [], moved);
    before.buffs = changedBuffs(buffsBefore, this.captureBuffs());
    const steps = parseTurnHistory(this.turnState.history);
    steps.push(before);
    this.turnState.history = stringifyTurnHistory(steps);
  }

  /** Does what a press of the round asked for, in the order it asked. */
  private perform(effects: readonly TurnEffect[]): void {
    for (const effect of effects) {
      switch (effect.kind) {
        case 'write':
          this.write(effect.fields);
          break;
        case 'announce':
          this.announceCharacter(effect.identifier, effect.announcement);
          break;
        case 'roundStart':
          this.chat.sendSystemNotice('round', encodeI18nMessage('feature.turnOrder.roundStart', { n: effect.round }));
          break;
        case 'roundEnd':
          this.chat.sendSystemNotice('round', encodeI18nMessage('feature.turnOrder.roundEnd', { n: effect.round }));
          break;
        case 'sidePhaseStart':
          this.chat.sendSystemNotice(
            'round',
            encodeI18nMessage('feature.turnOrder.sidePhaseStart', { name: this.saidSideName(effect.side) })
          );
          break;
        case 'reset':
          this.chat.sendSystemNotice('round', encodeI18nMessage('feature.turnOrder.resetAnnounce'));
          break;
        case 'buffs':
          this.expireBuffs(effect.timing, this.actorOf(effect.identifier));
          break;
        case 'giveBack':
          this.giveBack(effect.identifier);
          break;
        case 'ground':
          this.springGround(effect.identifier, effect.moment);
          break;
        case 'turnStarted':
          this.hooks.turnStarted(effect.identifier);
          break;
        case 'turnEnded':
          this.hooks.turnEnded();
          break;
      }
    }
  }

  private write(fields: Partial<TurnSnapshot>): void {
    const turnState = this.turnState;
    if (fields.round !== undefined) turnState.round = fields.round;
    if (fields.phase !== undefined) turnState.phase = fields.phase;
    if (fields.currentIdentifier !== undefined) turnState.currentIdentifier = fields.currentIdentifier;
    if (fields.currentSide !== undefined) turnState.currentSide = fields.currentSide;
    if (fields.acted !== undefined) turnState.actedIdentifiers = [...fields.acted];
    if (fields.holding !== undefined) turnState.holding = writeTurnHolding(fields.holding);
    if (fields.turnStart !== undefined) turnState.turnStart = fields.turnStart;
    if (fields.opening !== undefined) this.writeOpening(fields.opening);
  }

  /**
   * Starts writing down what the opening of a piece's turn counts down, or, for none, lets go of what
   * was written; only the countdown of the press that opened the turn is written into it.
   */
  private writeOpening(identifier: string): void {
    this.opening = identifier.length > 0 ? { identifier, buffs: [] } : null;
    const written = writeTurnOpening(this.opening);
    if (this.turnState.turnOpening !== written) this.turnState.turnOpening = written;
  }

  private captureBuffs(): Map<string, BuffSnapshotEntry[]> {
    const captured = new Map<string, BuffSnapshotEntry[]>();
    for (const character of this.buffCarriers()) {
      captured.set(character.identifier, character.buffs.snapshot());
    }
    return captured;
  }

  private applyStep(step: TurnStep): void {
    const turnState = this.turnState;
    turnState.round = step.round;
    turnState.phase = step.phase;
    turnState.currentIdentifier = step.currentIdentifier;
    turnState.currentSide = step.currentSide;
    turnState.actedIdentifiers = [...step.acted];
    turnState.holding = step.holding;
    for (const entry of step.buffs) {
      this.objectStore.get<GameCharacter>(entry.identifier)?.buffs.restore(entry.buffs);
    }
  }

  /**
   * Sets off whatever the piece taking or leaving a turn is standing on.
   *
   * The round is the only thing that knows a piece stood somewhere rather than crossed it, so
   * the round is what tells the ground. The moment is handed over rather than asked for, so
   * that the ground never has to know how a table counts its turns.
   *
   * Only the peer that pressed runs this, as with the buff countdown beside it: a room of five
   * would otherwise burn a piece five times over.
   */
  private springGround(identifier: string, moment: TriggerMoment): void {
    const character = this.objectStore.get<GameCharacter>(identifier);
    if (!(character instanceof GameCharacter)) return;
    try {
      this.triggerFire.standingOn(character, moment);
    } catch (reason) {
      // Ground that will not go off is no reason for the round to stop turning.
      Logger.warn('[TurnOrder] trigger did not fire', reason);
    }
  }

  /**
   * Counts down whatever this moment belongs to. A buff pinned to a trigger character
   * waits for that character's turn, so the whole table is asked and only the buffs whose
   * moment it is answer.
   */
  private actorOf(identifier: string): BuffTurnActor {
    const character = this.objectStore.get<GameCharacter>(identifier);
    return { identifier, name: character?.name ?? '' };
  }

  /**
   * Runs out the buffs whose moment it is, and moves the status of those whose effect moves at it: a
   * buff with a moment of its own for that, and one never counted down at the end of the round. Only
   * the peer that pressed runs this, so the countdown drops once, and an effect moves once, even
   * between peers.
   */
  private expireBuffs(timing: BuffTiming, acting: BuffTurnActor): void {
    if (!this.turnState.buffDecay) return;

    const opening = timing === 'turnStart' ? this.opening : null;
    const entries: ExpiredBuffEntry[] = [];
    for (const character of this.buffCarriers()) {
      const due = opening ? character.buffs.dueAt(timing, acting) : [];
      if (opening && due.length > 0) opening.buffs.push({ identifier: character.identifier, buffs: due });
      const ranOut = new Map<string, number>();
      const buffNames = character.buffs.expireAt(timing, acting, ranOut);
      if (ranOut.size > 0) {
        noteRanOut(due, ranOut);
        const step = this.ranOut;
        if (step) step.set(character.identifier, new Map([...(step.get(character.identifier) ?? []), ...ranOut]));
      }
      if (buffNames.length > 0) entries.push({ characterName: this.saidTo(character), buffNames });
    }
    if (opening) this.turnState.turnOpening = writeTurnOpening(opening);

    const detail = formatExpiredBuffs(entries);
    if (detail !== '') {
      this.chat.sendSystemNotice('round', encodeI18nMessage('feature.turnOrder.buffExpired', { detail }));
    }
  }

  /**
   * The name a piece goes by in a line everyone reads: its own where the players can see it, and the
   * marks a hidden name goes by where they cannot, as a name would give away what stands in the dark
   * or has been put out of sight.
   */
  private saidTo(character: GameCharacter): string {
    return this.vision.isSeenByParty(character) ? this.names.said(character) : SAID_HIDDEN_NAME;
  }

  /**
   * Gives back what the opening of the piece's turn counted down, as it begins to wait: every buff
   * counted gets its round back, and one that ran out comes back, the last counted put back first.
   * Only the peer that pressed runs this, as with the countdown itself.
   */
  private giveBack(identifier: string): void {
    const opening = readTurnOpening(this.turnState.turnOpening);
    this.turnState.turnOpening = '';
    if (!opening || opening.identifier !== identifier || opening.buffs.length < 1) return;
    for (const entry of [...opening.buffs].reverse()) {
      this.objectStore.get<GameCharacter>(entry.identifier)?.buffs.putBack(entry.buffs);
    }
    this.announceCharacter(identifier, 'buffsGivenBack');
  }

  /**
   * Says in chat whose turn it is. A piece the players cannot see goes unnamed, since everyone
   * reads the line and a name would give away what is standing in the dark, and a piece whose name
   * is hidden goes by the label for a hidden name.
   */
  private announceCharacter(identifier: string, announcement: TurnAnnouncement | 'buffsGivenBack'): void {
    const character = this.objectStore.get<GameCharacter>(identifier);
    if (!character) return;
    this.chat.sendSystemNotice(
      'round',
      this.vision.isSeenByParty(character)
        ? encodeI18nMessage(`feature.turnOrder.${announcement}`, { name: this.names.said(character) })
        : encodeI18nMessage(`feature.turnOrder.${announcement}Unseen`)
    );
  }
}
