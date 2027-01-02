import { inject, Injectable } from '@angular/core';
import { CardGameService } from '@axe/application/card/card-game.service';
import { CardHandsService } from '@axe/application/card/card-hands.service';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PartyService } from '@axe/application/party/party.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { RoomRulesService } from '@axe/application/tabletop/room-rules.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { TriggerFireService } from '@axe/application/tabletop/trigger-fire.service';
import { callFocusViews, type SaidTrail } from '@axe/core/event/domain-events';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CardStack } from '@axe/domain/card/card-stack';
import { characterHolderOf } from '@axe/domain/card/hand-location';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { findByReference } from '@axe/domain/hotbar/hotbar-reference';
import { shiftBetweenCells, shiftThing } from '@axe/domain/tabletop/board-switch/switch-copy';
import type {
  SwitchArea,
  SwitchDeal,
  SwitchFocus,
  SwitchHandout,
  SwitchMove,
} from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { middleCellOf, switchHostCells } from '@axe/domain/tabletop/board-switch/switch-host';
import { stepsWithin } from '@axe/domain/tabletop/board-switch/switch-reach';
import {
  areaLineAtOnce,
  areaReaches,
  movedCellOf,
  switchTurnStep,
  wholeTurn,
} from '@axe/domain/tabletop/board-switch/switch-table-action';
import { cellCenterOf, cellColRow, CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { pieceCellOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { benchIdOf, TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { sideOfPiece } from '@axe/domain/tabletop/zone/zone-sides';
import { SwitchHandoutService } from '@axe/features/tabletop/board-switch/switch-handout.service';

/** What a press tells the actions that work on the table and the pieces on it. */
export interface SwitchTablePress {
  /** The piece the presser is speaking as, or null where they speak as themselves. */
  presser: GameCharacter | null;
  /** The thing the switch sits on, where it is one laid on the table or ground painted on it. */
  host: TabletopObject | TableTrigger | null;
  /** The cells of the table being looked at that the switch's thing stands over. */
  hostCells: ReadonlySet<number>;
  /** The storey it is on, counted from the ground up. */
  hostStorey: number;
  /** The cells of the table being looked at, or null where it has none to count. */
  grid: CellGrid | null;
  tab: ChatTab | null;
  /** The dice system the switch's lines are rolled under, empty for the one each piece rolls under. */
  gameType: string;
  /** The name the presser goes by in the chat. */
  presserName: string;
  /** The user the presser is, whose seat's hand cards are dealt into. */
  presserUserId: string;
  /** What the switch is called: the name of what it sits on, else its label, else nothing. */
  switchName: string;
  /** The switches that led to what is said for it (see `ChatMessageService.alongTrail`). */
  trail: SaidTrail;
}

/**
 * Carries out what a switch does to the table and the pieces on it, on the seat that pressed it:
 * strikes every piece within an area, moves a thing, deals cards from a deck, shows the presser a
 * note, and brings every screen's view to a place on the table.
 */
@Injectable({ providedIn: 'root' })
export class SwitchTableActionsService {
  private readonly objectStore = inject(ObjectStore);
  private readonly macro = inject(CharacterMacroService);
  private readonly chat = inject(ChatMessageService);
  private readonly parties = inject(PartyService);
  private readonly roomRules = inject(RoomRulesService);
  private readonly concealment = inject(ConcealmentService);
  private readonly fire = inject(TriggerFireService);
  private readonly cards = inject(CardGameService);
  private readonly storeys = inject(StoreyViewService);
  private readonly hands = inject(CardHandsService);
  private readonly images = inject(ImageStorage);
  private readonly handouts = inject(SwitchHandoutService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * Has every piece within the area say the line as itself, the nearest first, so what it writes
   * lands on each of them. Where the dice are rolled once for all, the presser's piece says it once
   * at them all instead, aimed at them all at once (see `areaLineAtOnce`), which throws the dice once
   * and still writes a line for each; with no piece to say it, each says it as before.
   *
   * The area is counted in steps from the cells the switch stands over, or from the presser's piece,
   * as reach is (`stepsWithin`), walls not counted. Pieces out of sight or in the graveyard are not
   * on the table, and are left out.
   */
  async strike(action: SwitchArea, press: SwitchTablePress): Promise<void> {
    const line = action.line.trim();
    const { grid, tab } = press;
    if (line.length < 1 || !grid || !tab) return;
    const centre = action.centre === 'host' ? press.hostCells : this.cellsOfPiece(press.presser, grid);
    if (centre.size < 1) return;
    const steps = stepsWithin(grid, centre, action.radius);
    const sideOf = this.sideOfPiece();
    const presserSide = press.presser ? sideOf(press.presser) : null;
    const storey = action.centre === 'host' || !press.presser ? press.hostStorey : this.storeys.storeyOf(press.presser);
    const struck = this.storeys
      .onStorey(this.objectStore.getObjects<GameCharacter>(GameCharacter), storey)
      .filter((piece) => piece.location.name === 'table' && benchIdOf(piece) === '')
      .map((piece) => ({ piece, step: steps.get(pieceCellOf(grid, piece, grid.sizePx)) }))
      .filter(
        (found): found is { piece: GameCharacter; step: number } =>
          found.step !== undefined &&
          areaReaches(action.side, { isNpc: found.piece.isNpc, side: sideOf(found.piece) }, presserSide)
      )
      .sort((left, right) => left.step - right.step)
      .map((found) => found.piece);
    if (struck.length < 1) return;
    const options = {
      tab,
      gameType: press.gameType || undefined,
      mastersWords: true,
      rulesWords: true,
      trail: press.trail,
    };
    if (action.sharedRoll && press.presser) {
      await this.macro.sendAsCharacter(press.presser, areaLineAtOnce(line), { ...options, targets: struck });
      return;
    }
    for (const piece of struck) await this.macro.sendAsCharacter(piece, line, options);
  }

  /**
   * Moves the thing a switch names, as a hand would: sets it on a cell or shifts it by so many, then
   * raises or lowers it, then turns it. What is set on a cell is the cell under its middle, the later
   * of the two where it spans an even number (`middleCellOf`), as a copy is set round a switch. A
   * piece is carried as `TriggerFireService.carryTo` carries it, what it rides and what goes with it
   * along. Anything else keeps where it stands on its cell as it goes. Something out of sight, gone,
   * or bound for a cell off the board stays where it is; a thing that cannot be turned is not.
   */
  move(action: SwitchMove, press: SwitchTablePress): void {
    const grid = press.grid;
    const thing = this.concealment.find(action.target, this.concealment.concealable());
    if (!grid || !thing) return;
    const piece = thing instanceof GameCharacter ? thing : null;
    const from = piece ? pieceCellOf(grid, piece, grid.sizePx) : middleCellOf(grid, switchHostCells(thing, grid));
    const to = movedCellOf(grid, from, action);
    if (to < 0) return;
    if (to !== from) this.setOn(thing, piece, from, to, grid);
    if (action.lift !== 0) thing.altitude = thing.altitude + action.lift;
    if (action.turn !== 0 && turnable(thing)) {
      thing.rotate = wholeTurn(thing.rotate + action.turn * switchTurnStep(grid));
    }
  }

  /**
   * Deals cards off the top of the deck a switch names into the presser's hand: their piece's, where
   * the room offers pieces hands and the presser speaks as one, else their seat's. A deck holding
   * fewer than asked deals what it has, and the master is told how many it fell short by. A seat that
   * may not hold cards is dealt none.
   */
  deal(action: SwitchDeal, press: SwitchTablePress): void {
    const stacks = this.objectStore.getObjects<CardStack>(CardStack).filter((stack) => stack.location.name === 'table');
    const deck = findByReference(stacks, action.deck.identifier, action.deck.name)?.thing;
    if (!deck) return;
    const holder = this.handFor(action, press);
    if (holder.length < 1) return;
    const dealt = this.cards.drawCards(deck, action.count);
    if (dealt.length > 0) this.cards.enterHand(dealt, holder);
    if (dealt.length < action.count && press.tab) {
      const line = this.t('feature.boardSwitch.dealShort', {
        deck: deck.name.trim() || this.t('feature.boardSwitch.unnamedThing'),
        count: action.count,
        dealt: dealt.length,
      });
      this.chat.sendSecretSystemMessageToTab(press.tab, line);
    }
  }

  /**
   * Shows the note on the presser's screen alone, and tells the master in a line kept back who has
   * read which. It does not wait for the box to close.
   */
  showHandout(action: SwitchHandout, press: SwitchTablePress): void {
    const title = action.title.trim() || press.switchName || this.t('feature.boardSwitch.unlabeled');
    const image = findByReference(this.images.images, action.image.identifier, action.image.name)?.thing;
    void this.handouts.show({ title, imageIdentifier: image?.identifier ?? '', text: action.text.trim() });
    if (!press.tab) return;
    const line = this.t('feature.boardSwitch.handoutSeen', { name: press.presserName, title });
    this.chat.sendSecretSystemMessageToTab(press.tab, line);
  }

  /**
   * Brings every screen's view to where a switch says, as the master's call to look does: to the
   * presser's piece, to the switch's thing or another it names, or to a cell of the table in view. A
   * piece is gone to as a piece, so a screen that cannot see it stays where it is; anything else by
   * the middle of the cells it stands over (`middleCellOf`). Something put out of sight or gone, or a
   * cell off the board, is not gone to, so that the call tells nobody where a hidden thing stands.
   */
  focus(action: SwitchFocus, press: SwitchTablePress): void {
    const thing = this.focusedThing(action, press);
    if (thing instanceof GameCharacter) {
      callFocusViews({ piece: thing.identifier });
      return;
    }
    const grid = press.grid;
    if (!grid) return;
    const cell =
      action.on === 'cell'
        ? cellIndexOf(grid, action.col, action.row)
        : thing
          ? middleCellOf(grid, switchHostCells(thing, grid))
          : -1;
    if (cell < 0) return;
    const { x, y } = cellCenterOf(grid, cell);
    callFocusViews({ table: TableSelecter.instance.viewTableIdentifier, x, y, z: 0 });
  }

  /** The thing a switch brings the views to, null for a cell, or for one out of sight or gone. */
  private focusedThing(action: SwitchFocus, press: SwitchTablePress): TabletopObject | TableTrigger | null {
    switch (action.on) {
      case 'presser':
        return press.presser;
      case 'host':
        return press.host instanceof TabletopObject && this.concealment.isConcealed(press.host) ? null : press.host;
      case 'thing':
        return this.concealment.find(action.target, this.concealment.concealable());
      case 'cell':
        return null;
    }
  }

  /** The hand a deal goes into, empty for none: the presser's piece's where it may hold one, else the seat's. */
  private handFor(action: SwitchDeal, { presser, presserUserId }: SwitchTablePress): string {
    if (action.to === 'piece' && presser && this.hands.characterHandsOffered()) {
      if (!presser.holdsHand) presser.handHeld = '1';
      return characterHolderOf(presser.identifier);
    }
    return this.hands.mayHoldCards() ? presserUserId : '';
  }

  private setOn(thing: TabletopObject, piece: GameCharacter | null, from: number, to: number, grid: CellGrid): void {
    if (piece) {
      const { col, row } = cellColRow(grid, to);
      this.fire.carryTo(piece, col, row, TableSelecter.instance.viewTable);
      return;
    }
    if (from < 0) return;
    shiftThing(thing, shiftBetweenCells(grid, from, to));
    thing.update();
  }

  private cellsOfPiece(piece: GameCharacter | null, grid: CellGrid): ReadonlySet<number> {
    if (!piece || piece.location.name !== 'table') return new Set();
    const cell = pieceCellOf(grid, piece, grid.sizePx);
    return new Set(cell < 0 ? [] : [cell]);
  }

  /** Which side each piece stands on, as the table being looked at tells sides apart. */
  private sideOfPiece(): (piece: GameCharacter) => string | null {
    const parties = this.parties
      .parties()
      .map((party) => ({ identifier: party.identifier, alliedWith: party.alliedWith }));
    return sideOfPiece(this.roomRules.rulesFor(TableSelecter.instance.viewTable).hostilityBy, parties);
  }
}

/** Whether a thing can be turned: one with a turn of its own that may be set. */
function turnable<T extends object>(thing: T): thing is T & { rotate: number } {
  for (let held: object | null = thing; held; held = Object.getPrototypeOf(held)) {
    const found = Object.getOwnPropertyDescriptor(held, 'rotate');
    if (found) return found.writable === true || typeof found.set === 'function';
  }
  return false;
}
