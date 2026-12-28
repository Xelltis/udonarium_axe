import { inject, Injectable } from '@angular/core';
import type { AgentHandler } from '@axe/application/agent/agent-tool-runner.service';
import { AgentViews } from '@axe/application/agent/agent-views.service';
import { PictureEffectService } from '@axe/application/character/picture-effect.service';
import { ImageTagLockService } from '@axe/application/file/image-tag-lock.service';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { toSortableValue } from '@axe/application/inventory/game-object-inventory-helpers';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { CastPlaceService } from '@axe/application/tabletop/cast-place/cast-place.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { PieceStepService } from '@axe/application/tabletop/piece-step.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { StandingGroundService } from '@axe/application/tabletop/standing-ground.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { AgentToolError } from '@axe/core/agent/agent-error';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { GameObject } from '@axe/core/sync/game-object';
import { delay } from '@axe/core/util/delay';
import { takesSharedValue, writeElementField } from '@axe/domain/character/alias-mate-follow';
import { portraitEntriesOf, usePortraitFolder } from '@axe/domain/character/character-portrait';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pictureEffectPresetCode, type PictureEffectPresetId } from '@axe/domain/character/picture-effect';
import { type PictureEffectChange, readPictureEffectCode } from '@axe/domain/character/picture-effect-words';
import { pictureEffectAskedInRoom } from '@axe/domain/character/picture-look-of';
import { hasPortraitFolder } from '@axe/domain/character/portrait-folders';
import { findImageIdentifierByName } from '@axe/domain/chat/chat-portrait-command';
import { DataElement } from '@axe/domain/data/data-element';
import { SortOrder } from '@axe/domain/data/data-summary-setting';
import { findReferencedElement } from '@axe/domain/data/element-reference';
import { pickableImages } from '@axe/domain/media/pickable-images';
import { cellCenterOf } from '@axe/domain/tabletop/fog/cell-grid';
import { AgentChatTools } from '@axe/features/agent-tools/agent-chat-tools.service';
import { findOne, numberArg, textArg } from '@axe/features/agent-tools/agent-lookup';
import { AgentReadTools } from '@axe/features/agent-tools/agent-read-tools.service';
import { turnSortValuesFor } from '@axe/features/agent-tools/agent-turn-values';

/** How long a resource change said in chat is waited for before the value is read as it stands. */
const CHANGE_WAIT_MS = 3000;

/**
 * Refuses a code with words it would pass over, rather than laying it in part: words that name no
 * effect, and a second of a family, which keeps two blinks off one picture.
 */
function refuseWordsPassedOver(unread: readonly string[], repeated: readonly string[]): void {
  if (unread.length > 0) {
    throw new AgentToolError('invalid_input', `These words name no effect: ${unread.join(' ')}.`);
  }
  if (repeated.length > 0) {
    throw new AgentToolError(
      'invalid_input',
      `A picture takes one effect of each family, and these repeat a family: ${repeated.join(' ')}.`
    );
  }
}
/** The characters a resource's name may not hold, since the chat syntax reads them as its own. */
const SYNTAX_IN_NAME = /[\s:+\-=>^&{}()[\]/<]/;

/**
 * The tools that change pieces and their sheets, the targets and the turn order, as the linked seat:
 * each goes the way the seat's own hand would, a move landing as a drag lands and a resource change
 * said in chat as the seat would say it, so that the table logs it as it logs the seat's.
 */
@Injectable({ providedIn: 'root' })
export class AgentPieceTools {
  private readonly read = inject(AgentReadTools);
  private readonly chatTools = inject(AgentChatTools);
  private readonly views = inject(AgentViews);
  private readonly tabletop = inject(TabletopService);
  private readonly steps = inject(PieceStepService);
  private readonly history = inject(TableHistoryService);
  private readonly castPlaces = inject(CastPlaceService);
  private readonly ground = inject(StandingGroundService);
  private readonly actions = inject(TabletopActionService);
  private readonly targets = inject(PieceTargetService);
  private readonly turns = inject(TurnOrderService);
  private readonly inventory = inject(GameObjectInventoryService);
  private readonly permission = inject(RolePermissionService);
  private readonly tagLock = inject(ImageTagLockService);
  private readonly imageStorage = inject(ImageStorage);
  private readonly pictureEffects = inject(PictureEffectService);

  readonly handlers: Readonly<Record<string, AgentHandler>> = {
    move_piece: (args) => this.move(this.pieceToChange(textArg(args, 'piece')), args),
    change_resource: (args, { signal }) => this.changeResource(args, signal),
    set_sheet_value: (args) => this.setSheetValue(args),
    set_piece_picture: (args) => this.setPicture(args),
    set_piece_effects: (args) => this.setEffects(args),
    add_buff: (args) => {
      const piece = this.buffsOpen(this.pieceToChange(textArg(args, 'piece')));
      piece.buffs.addRound(textArg(args, 'name').trim(), textArg(args, 'note'), numberArg(args, 'rounds', 3));
      return this.views.piece(piece);
    },
    remove_buff: (args) => {
      const piece = this.buffsOpen(this.pieceToChange(textArg(args, 'piece')));
      const name = textArg(args, 'name').trim();
      if (!piece.buffs.delete(name)) {
        throw new AgentToolError('not_found', `${this.views.nameOf(piece)} has no buff named ${name}.`);
      }
      return this.views.piece(piece);
    },
    set_targets: (args) => {
      const pieces = ((args['pieces'] as string[] | undefined) ?? []).map((reference) => this.read.piece(reference));
      if (pieces.length === 0) this.targets.clear();
      else this.targets.setOnly(pieces);
      const aimed = this.targets.onTable();
      return { targets: aimed.map((piece) => ({ id: piece.identifier, name: this.views.nameOf(piece) })) };
    },
    advance_turn: (args) => this.advanceTurn(textArg(args, 'action'), textArg(args, 'piece')),
    set_turn_order: (args) => this.setTurnOrder((args['pieces'] as string[] | undefined) ?? []),
    create_piece: (args) => this.create(args),
    remove_piece: (args) => {
      const piece = this.pieceToChange(textArg(args, 'piece'));
      const name = this.views.nameOf(piece);
      piece.setLocation('common');
      return { removed: { id: piece.identifier, name } };
    },
  };

  /**
   * A piece this seat sees, by id or name, to change as the screen lets the seat change it by a drag,
   * its sheet or its menu (`RolePermissionService.canHandle`), or a refusal: a player the room keeps to
   * their own pieces changes only theirs and those everyone may use. The refusal names the piece only
   * as the seat is shown it. Every tool here that moves a piece or writes to it finds it this way.
   */
  private pieceToChange(reference: string): GameCharacter {
    const piece = this.read.piece(reference);
    if (!this.permission.canHandle(piece)) {
      throw new AgentToolError(
        'not_allowed',
        `The room keeps this seat to its own pieces and those everyone may use, so it may not change ${this.views.nameOf(piece)}; ask the game master.`
      );
    }
    return piece;
  }

  private async move(piece: GameCharacter, args: Readonly<Record<string, unknown>>): Promise<unknown> {
    const table = this.tabletop.currentTable;
    const cell = this.cellAt(args);
    if (typeof args['altitude'] === 'number') piece.altitude = args['altitude'];
    const walk = this.history.quietly(() => this.history.follow(piece));
    try {
      await this.steps.step(piece, table, this.views.grid(table), cell, true);
      walk.include(() => this.castPlaces.settle([piece]));
    } finally {
      walk.end();
    }
    return this.views.piece(piece);
  }

  /** The cell of the table in view at the square given, or a refusal naming the table's size. */
  private cellAt(args: Readonly<Record<string, unknown>>): number {
    const square = { col: numberArg(args, 'col', 0), row: numberArg(args, 'row', 0) };
    const cell = this.views.cellOf(square);
    if (cell < 0) {
      const grid = this.views.grid();
      throw new AgentToolError(
        'invalid_input',
        `Square ${square.col}, ${square.row} is off the table, which is ${grid.cols} by ${grid.rows} squares.`
      );
    }
    return cell;
  }

  private async changeResource(args: Readonly<Record<string, unknown>>, signal: AbortSignal): Promise<unknown> {
    const piece = this.sheetOpen(this.pieceToChange(textArg(args, 'piece')));
    const name = textArg(args, 'name').trim();
    const by = args['by'];
    const to = args['to'];
    if ((typeof by === 'number') === (typeof to === 'number')) {
      throw new AgentToolError('invalid_input', 'Give either by or to, not both and not neither.');
    }
    if (SYNTAX_IN_NAME.test(name)) {
      throw new AgentToolError('invalid_input', `${name} cannot be changed this way; write it with set_sheet_value.`);
    }
    const slot = textArg(args, 'part') === 'maximum' ? 'max' : 'now';
    const before = piece.status.getValue(name, slot);
    if (before === null) {
      throw new AgentToolError('not_found', `${this.views.nameOf(piece)} has no resource named ${name}.`);
    }
    const mark = slot === 'max' ? '^' : '';
    const change = typeof to === 'number' ? `=${to}` : `${(by as number) < 0 ? '-' : '+'}${Math.abs(by as number)}`;
    const target = typeof to === 'number' ? to : before + (by as number);
    if (target !== before) {
      await this.chatTools.say(`:${name}${mark}${change}`, piece.identifier, '', '', signal);
      await this.settled(() => piece.status.getValue(name, slot) !== before, signal);
    }
    return { piece: this.views.nameOf(piece), resource: name, before, after: piece.status.getValue(name, slot) };
  }

  /** Waits until a test holds, a while at most. */
  private settled(holds: () => boolean, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const end = Date.now() + CHANGE_WAIT_MS;
      const check = () => {
        if (holds() || Date.now() > end || signal.aborted) resolve();
        else setTimeout(check, 50);
      };
      check();
    });
  }

  /**
   * Has a piece show another of its pictures on the table, by its number counted from 1 or by the name
   * given to it, read as `@` at the end of a chat line reads one, saying nothing in chat; or has it take
   * a folder of its portraits into use, by the folder's name.
   */
  private setPicture(args: Readonly<Record<string, unknown>>): unknown {
    const piece = this.sheetOpen(this.pieceToChange(textArg(args, 'piece')));
    const name = textArg(args, 'name').trim();
    const number = numberArg(args, 'number', 0);
    if (typeof args['folder'] === 'string') {
      const folder = args['folder'].trim();
      if (name !== '' || number > 0) throw new AgentToolError('invalid_input', 'Give folder alone.');
      if (!hasPortraitFolder(piece, folder)) {
        throw new AgentToolError('not_found', `${this.views.nameOf(piece)} has no folder of portraits ${folder}.`);
      }
      usePortraitFolder(piece, folder);
      return { piece: this.views.nameOf(piece), pictures: this.views.pictures(piece) };
    }
    if ((name === '') === number < 1) throw new AgentToolError('invalid_input', 'Give either number or name.');
    const pictures = piece.imageDataElement?.children ?? [];
    const named =
      name === ''
        ? null
        : findImageIdentifierByName(
            portraitEntriesOf(piece, (identifier) => identifier),
            name
          );
    const index = named ? (named.identifier === '' ? -1 : named.index) : number - 1;
    if (index < 0 || index >= pictures.length || !piece.showPicture(index)) {
      throw new AgentToolError('not_found', `${this.views.nameOf(piece)} has no picture ${name || number}.`);
    }
    return { piece: this.views.nameOf(piece), pictures: this.views.pictures(piece) };
  }

  /**
   * Changes the effects on the picture a piece shows, saying nothing in chat: lays a state's by its id
   * or those a code names in place of those laid before, or takes them all off for an empty code, as
   * the piece's menu does; or makes what a name asks, read as a line of chat reads `《見た目:名前》`
   * (`pictureEffectAskedInRoom`), a kind or a family's having none changing its family alone. A code
   * with a word it cannot read, or two of one family, is refused whole rather than laid in part, and so
   * are a name that names nothing to lay, a piece the seat may not change the effects of, and a part.
   */
  private setEffects(args: Readonly<Record<string, unknown>>): unknown {
    const piece = this.read.piece(textArg(args, 'piece'));
    const preset = textArg(args, 'preset');
    const effects = args['effects'];
    const name = textArg(args, 'name');
    if ([preset !== '', typeof effects === 'string', name !== ''].filter(Boolean).length !== 1) {
      throw new AgentToolError('invalid_input', 'Give one of preset, effects or name.');
    }
    if (piece.isWrittenAsPart) {
      throw new AgentToolError('not_allowed', `${this.views.nameOf(piece)} is a part, which shows its body’s effects.`);
    }
    if (!this.pictureEffects.mayChange(piece)) {
      throw new AgentToolError('not_allowed', `This seat may not change the effects on ${this.views.nameOf(piece)}.`);
    }
    const change =
      name !== ''
        ? this.namedEffectChange(name)
        : this.effectChange(preset, typeof effects === 'string' ? effects : '');
    this.pictureEffects.apply(piece, change);
    return { piece: this.views.nameOf(piece), ...this.views.pictureEffects(piece) };
  }

  /** The change a preset or a code asks of a picture's effects, or a refusal naming the words it cannot lay. */
  private effectChange(preset: string, effects: string): PictureEffectChange {
    if (preset !== '') return { kind: 'lay', code: pictureEffectPresetCode(preset as PictureEffectPresetId) };
    if (effects.trim() === '') return { kind: 'clear' };
    const reading = readPictureEffectCode(effects);
    refuseWordsPassedOver(reading.unread, reading.repeated);
    return { kind: 'lay', code: reading.code };
  }

  /**
   * The change a name asks of a picture's effects, read in this room as a line of chat reads it, or a
   * refusal: for a name that names nothing, a state of the room with no look, and a code with words
   * it would pass over.
   */
  private namedEffectChange(name: string): PictureEffectChange {
    const asked = pictureEffectAskedInRoom(name);
    if (asked.kind === 'lookless') {
      throw new AgentToolError('invalid_input', `The room's state ${name} has no look to lay.`);
    }
    if (asked.kind === 'unknown') {
      throw new AgentToolError(
        'invalid_input',
        `${name} names no state of the room with a look, no state, no kind, no family with none and no effect.`
      );
    }
    refuseWordsPassedOver(asked.unread, asked.repeated);
    return asked.change;
  }

  private setSheetValue(args: Readonly<Record<string, unknown>>): unknown {
    const piece = this.pieceToChange(textArg(args, 'piece'));
    const item = this.sheetItem(piece, textArg(args, 'name'));
    writeValue(item, textArg(args, 'value'));
    return { piece: this.views.nameOf(piece), item: item.name, value: item.value };
  }

  /**
   * A piece whose sheet this seat may open, or a refusal: what a tool reads or writes of a sheet, a
   * resource among it, is kept to the pieces whose sheets the seat is shown.
   */
  private sheetOpen(piece: GameCharacter): GameCharacter {
    if (!this.views.sheetOpen(piece)) {
      throw new AgentToolError('not_allowed', `This seat may not open the sheet of ${this.views.nameOf(piece)}.`);
    }
    return piece;
  }

  /** A piece whose buffs this seat is shown, or a refusal: a piece may keep its buffs from the players. */
  private buffsOpen(piece: GameCharacter): GameCharacter {
    if (!this.views.buffsOpen(piece)) {
      throw new AgentToolError('not_allowed', `This seat is not shown the buffs of ${this.views.nameOf(piece)}.`);
    }
    return piece;
  }

  private sheetItem(piece: GameCharacter, name: string): DataElement {
    this.sheetOpen(piece);
    const item = this.views.sheetItemNamed(piece, name);
    if (!item) throw new AgentToolError('not_found', `${this.views.nameOf(piece)} has no sheet item named ${name}.`);
    return item;
  }

  private async advanceTurn(action: string, reference: string): Promise<unknown> {
    switch (action) {
      case 'next':
        this.turns.next();
        break;
      case 'previous':
        this.turns.prev();
        break;
      case 'to_piece': {
        if (!reference) throw new AgentToolError('invalid_input', 'to_piece needs a piece.');
        const piece = this.read.piece(reference);
        if (!this.turns.orderedCharacters().includes(piece)) {
          throw new AgentToolError('not_found', `${this.views.nameOf(piece)} is not in the turn order.`);
        }
        if (!this.turns.mayTakeTurnFor(piece.identifier)) {
          throw new AgentToolError(
            'not_allowed',
            `The room keeps this seat to its own pieces and those everyone may use, so it does not give the turn to ${this.views.nameOf(piece)}; it may still move the turn on with next.`
          );
        }
        this.turns.setCurrent(piece.identifier);
        break;
      }
      case 'next_round':
        await this.turns.advanceRound({ ask: false });
        break;
      case 'previous_round':
        this.turns.retreatRound();
        break;
      case 'reset':
        this.turns.reset();
        break;
      default:
        throw new AgentToolError('invalid_input', `There is no turn action called ${action}.`);
    }
    return this.read.handlers['get_turn_order']({}, { signal: new AbortController().signal });
  }

  /**
   * Puts pieces of the turn order in the order given by writing the sheet item the order is sorted by
   * on their sheets, as a value typed into the inventory is written (see {@link turnSortValuesFor}),
   * and answers what was written and the order as it then stands. Taken side by side, the sides keep
   * their places, and the answer says so where that leaves the pieces otherwise than given. A seat
   * puts the order in order where it may move the turn on (`TurnOrderService.canTakeTurns`), and
   * writes only on the sheets it may open and the pieces it may change ({@link pieceToChange}), as the
   * inventory's own cells: a player the room keeps to their own pieces names only theirs and those
   * everyone may use, and the others keep their places among them. It goes by what this seat is told
   * of the order, as get_turn_order tells it: the values it writes count on past those of the pieces
   * this seat sees and whose sheets it may open, and whether the order came out as given is read
   * among the pieces it sees, so neither the numbers written nor the answer tell of a piece kept from
   * it or a value on a sheet it may not open.
   */
  private async setTurnOrder(references: readonly string[]): Promise<unknown> {
    if (!this.turns.canTakeTurns) {
      throw new AgentToolError('not_allowed', 'This seat watches the room and may not change it.');
    }
    const item = this.inventory.sortTag.trim();
    if (!item) {
      throw new AgentToolError(
        'invalid_input',
        'The turn order follows the order the pieces were put on the table, sorted by no sheet item, so there is no value to write: name the item first, in the sort of summary-setting (change_object).'
      );
    }
    const descending = this.inventory.sortOrder === SortOrder.DESC;
    const order = this.turns.orderedCharacters();
    const given = references.map((reference) => this.pieceToChange(reference));
    for (const [place, piece] of given.entries()) {
      if (!order.includes(piece)) {
        throw new AgentToolError('not_found', `${this.views.nameOf(piece)} is not in the turn order.`);
      }
      if (given.indexOf(piece) !== place) {
        throw new AgentToolError('invalid_input', `${this.views.nameOf(piece)} is given more than once.`);
      }
    }
    const items = given.map((piece) => this.turnItem(this.sheetOpen(piece), item));
    const values = turnSortValuesFor(
      items.map((element) => toSortableValue(element)),
      order
        .filter((piece) => !given.includes(piece) && this.views.sees(piece) && this.views.sheetOpen(piece))
        .map((piece) => {
          const found = sortedItemOf(piece, item);
          return found ? toSortableValue(found) : null;
        }),
      descending
    );
    const written: { piece: string; before: number | string; after: number }[] = [];
    GameObject.batch(() => {
      given.forEach((piece, place) => {
        const element = items[place];
        const before = toSortableValue(element);
        if (before === values[place]) return;
        writeElementField(element, element.isNumberResource ? 'currentValue' : 'value', values[place]);
        written.push({ piece: this.views.nameOf(piece), before, after: values[place] });
      });
    });
    await delay();
    const now = this.turns.orderedCharacters().filter((piece) => this.views.sees(piece));
    const asGiven =
      this.turns.turnOrderMode === 'faction'
        ? now.filter((piece) => given.includes(piece)).every((piece, place) => piece === given[place])
        : given.every((piece, place) => now[place] === piece);
    return {
      item,
      written,
      ...(this.read.handlers['get_turn_order']({}, { signal: new AbortController().signal }) as object),
      ...(asGiven ? {} : { note: this.notAsGiven() }),
    };
  }

  /** Why the order came out otherwise than given, as the answer tells it. */
  private notAsGiven(): string {
    return this.turns.turnOrderMode === 'faction'
      ? 'Turns go side by side here: the pieces of each side go in the order given, and the sides keep the order the room takes them in.'
      : 'Some pieces did not come out in the order given, as a later step of the sort decided between values it could not tell apart. Read get_turn_order.';
  }

  /**
   * The item of a piece's sheet the turn order is sorted by, found as the inventory finds it, or a
   * refusal for a piece without one or one worked out from other values, which cannot be written.
   */
  private turnItem(piece: GameCharacter, item: string): DataElement {
    const found = sortedItemOf(piece, item);
    if (!found) {
      throw new AgentToolError(
        'not_found',
        `${this.views.nameOf(piece)} has no sheet item named ${item}, which the turn order is sorted by.`
      );
    }
    if (!takesSharedValue(found)) {
      throw new AgentToolError(
        'invalid_input',
        `${item} on the sheet of ${this.views.nameOf(piece)} cannot be written, as it is worked out from other values or takes no typed value.`
      );
    }
    return found;
  }

  /**
   * Puts a new piece on the table at a square, as a character this seat brings in of its own, which a
   * player the room offers nothing else to make may still do (`RolePermissionService.canMake`).
   */
  private async create(args: Readonly<Record<string, unknown>>): Promise<unknown> {
    if (!this.permission.canMake('own-character')) {
      throw new AgentToolError('not_allowed', 'This seat may not put a piece on the table here.');
    }
    const table = this.tabletop.currentTable;
    const cell = this.cellAt(args);
    const imageReference = textArg(args, 'image');
    const image = imageReference
      ? findOne(
          pickableImages(this.imageStorage.images, this.tagLock.sight()),
          imageReference,
          (each) => each.identifier,
          (each) => each.name,
          'image'
        ).identifier
      : '';
    const grid = this.views.grid(table);
    const centre = cellCenterOf(grid, cell);
    const piece = this.actions.createGameCharacterWith(
      { x: centre.x, y: centre.y, z: this.ground.heightPxAt(centre.x, centre.y) },
      textArg(args, 'name').trim(),
      image
    );
    if (typeof args['size'] === 'number') piece.size = args['size'];
    if (typeof args['npc'] === 'boolean') piece.isNpc = args['npc'];
    const unknown: string[] = [];
    for (const { name, value } of (args['values'] as { name: string; value: string }[] | undefined) ?? []) {
      const item = this.views.sheetItemNamed(piece, name);
      if (!item) unknown.push(name);
      else writeValue(item, value, true);
    }
    piece.update();
    const walk = this.history.quietly(() => this.history.follow(piece));
    await this.steps.step(piece, table, grid, cell, true).finally(() => walk.end());
    return { ...this.views.piece(piece), ...(unknown.length > 0 ? { unknown_items: unknown } : {}) };
  }
}

/** The item of a piece's sheet a sort by that name reads, as the inventory sorts pieces; null for one without. */
function sortedItemOf(piece: GameCharacter, item: string): DataElement | null {
  return piece.rootDataElement ? findReferencedElement(piece.rootDataElement, item) : null;
}

/**
 * Writes a value into a sheet item, as a number where the item holds one and the text reads as one;
 * a resource set afresh is full, its current value set with its maximum.
 */
function writeValue(item: DataElement, text: string, fresh = false): void {
  const number = Number(text);
  const numeric = text.trim() !== '' && Number.isFinite(number);
  const value = numeric && (typeof item.value === 'number' || item.isNumberResource) ? number : text;
  item.value = value;
  if (fresh && item.isNumberResource) item.currentValue = value;
}
