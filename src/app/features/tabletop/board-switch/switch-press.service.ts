import { inject, Injectable, Injector, Type } from '@angular/core';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import { TableTriggerService } from '@axe/application/tabletop/table-trigger.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import { Network } from '@axe/core/network/network';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Alarm } from '@axe/domain/alarm/alarm';
import { writeElementField } from '@axe/domain/character/alias-mate-follow';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { DEFAULT_PEER_ROLE, PeerRole } from '@axe/domain/peer/peer-role';
import { BoardSwitch, spendSwitch, switchHasGoFor } from '@axe/domain/tabletop/board-switch/board-switch';
import { chainMayGoOn } from '@axe/domain/tabletop/board-switch/switch-chain';
import { SwitchDefinition, switchDoesAnything } from '@axe/domain/tabletop/board-switch/switch-definition';
import { listsHeardFor, SwitchHeard, SwitchWord } from '@axe/domain/tabletop/board-switch/switch-heard';
import { switchHostCells, switchHostSaidNameOf } from '@axe/domain/tabletop/board-switch/switch-host';
import {
  pressRefusal,
  SwitchPressState,
  SwitchReach,
  SwitchRefusal,
} from '@axe/domain/tabletop/board-switch/switch-press-rules';
import { stepsToReach } from '@axe/domain/tabletop/board-switch/switch-reach';
import {
  SwitchRequirementVerdict,
  SwitchWeighing,
  weighSwitchRequirements,
} from '@axe/domain/tabletop/board-switch/switch-requirement';
import { switchSheetValueOf } from '@axe/domain/tabletop/board-switch/switch-sheet';
import { cellColRow, CellGrid, cellGridOf, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { cellsInSight } from '@axe/domain/tabletop/ground-in-sight';
import { pieceCellOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { storeyOf } from '@axe/domain/tabletop/storeys/storey-tag';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import type {
  SwitchActionRunService,
  SwitchPressContext,
} from '@axe/features/tabletop/board-switch/switch-action-run.service';

/** How long a switch stays down after a press, so a double click or an eager finger presses once. */
export const SWITCH_COOLDOWN_MS = 1500;

const NO_CELLS: ReadonlySet<number> = new Set();

/** How a press turned out: done, turned away for a reason, or ignored as a switch still going. */
export type SwitchPressOutcome = 'pressed' | 'busy' | SwitchRefusal;

export interface SwitchPressOptions {
  /** The master trying the switch out, which neither counts as a press nor is held to its count. */
  trial?: boolean;
  /**
   * The piece pressing it, where that is not the piece the chat speaks as: the one a seat looks out
   * of in the first-person view. Its reach is measured, its presses counted, and it speaks the
   * switch's lines, as the chat's speaker does on the table.
   */
  presser?: GameCharacter;
  /**
   * Set off by the presser's piece coming near as a hand moved it, rather than pressed: how near it
   * stands and whether the switch is seen are not asked, as the piece is there.
   */
  approach?: boolean;
}

/** Whoever sets a switch off, as far as what it does tells one from another. */
export interface PressingSeat {
  readonly userId: string;
  /** The name they go by in the chat. */
  readonly name: string;
  readonly role: PeerRole;
}

/** What sets a switch off: a press, or a line it listens for. */
interface SwitchGoing {
  readonly trial: boolean;
  /** The piece that sets it off, or null where somebody does as themselves. */
  readonly character: GameCharacter | null;
  readonly who: PressingSeat;
  /** The switches that led to it, the first set off first. */
  readonly chain: readonly string[];
  /** The tab the line that set off the first of them was said in, or null where a press did. */
  readonly saidIn: ChatTab | null;
  /** The words, of those the switch listens for, the line was heard as; left out where no line sets it off. */
  readonly words?: (heard: SwitchHeard) => readonly SwitchWord[];
}

/** A line a switch listens for, as it sets the switch off. */
export type SwitchHearing = Required<Omit<SwitchGoing, 'trial'>>;

/** How a press of a switch found somewhere turned out, and which switch it was. */
export interface SwitchPressAnswer {
  readonly outcome: SwitchPressOutcome;
  readonly target: BoardSwitch;
}

/** What the switch sits on, as far as pressing it needs to know. */
export interface SwitchHost {
  /** The name it speaks under where it speaks for itself. */
  name: string;
  /** The cells it stands over on the table being looked at (see `switchHostCells`), none where it stands off it. */
  cells: ReadonlySet<number>;
  /** The storey it is on, counted from the ground up. */
  storey: number;
}

/**
 * Presses switches on the table, on the seat of whoever pressed them.
 *
 * One seat has to carry a press out, or a room of five would say the line five times. It is the
 * seat that pressed, since that is the one that knows it happened, and what it says and plays
 * reaches the others the way anything said or played does.
 *
 * What a switch does is done in order, each thing after the wait written on it, and a line is
 * sent before the next thing starts so the room reads them in the order they were written. While
 * a switch is still going, and for a moment after it was pressed, pressing it again does nothing.
 * A switch that counts its presses writes the press down before doing anything, so a second seat
 * pressing it a moment later finds it already spent. One going on and off by turns turns over
 * before doing anything for the same reason, and does what it does as it goes on or as it goes off;
 * going on and then off again is one press of its count, written down as it goes off.
 *
 * A switch may set other switches going in turn, each done as the presser pressing it, five deep
 * at most past the one pressed, and none twice in one press.
 *
 * A switch may go one of several ways: by a roll made as the presser's piece, by a flag or a value
 * on the presser's sheet, by a lot drawn, or by a button the presser chooses in a box on their own
 * screen. It does what the way it went holds, in order, as it does what it holds itself, and waits
 * for the dice or the button before it goes on; it counts as still going while it waits.
 *
 * A switch may also go off for a line it listens for (`SwitchHearingService`), as whoever said the
 * line pressing it, on their seat or, for one a room server keeps from their seat, on a master's.
 *
 * What a switch does is done by `SwitchActionRunService`, fetched the first time a switch does
 * anything: whether a press goes through is answered here, with the app, and written down before
 * anything is fetched.
 */
@Injectable({ providedIn: 'root' })
export class SwitchPressService {
  private readonly macro = inject(CharacterMacroService);
  private readonly speaker = inject(ChatSpeakerService);
  private readonly vision = inject(VisionService);
  private readonly storeys = inject(StoreyViewService);
  private get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }
  private readonly objectStore = inject(ObjectStore);
  private readonly triggers = inject(TableTriggerService);
  private readonly flags = inject(SwitchFlagService);
  private readonly history = inject(TableHistoryService);
  private readonly injector = inject(Injector);
  private readonly loadFailureNotice = inject(LOAD_FAILURE_NOTICE);
  private readonly t = inject(TRANSLATE_FN);

  /** The switches going now, each with what settles once it is done. */
  private readonly running = new Map<string, Promise<void>>();
  private readonly pressedAt = new Map<string, number>();

  /**
   * What the switch sits on: its name as a line said as it gives it (`switchHostSaidNameOf`), and the
   * cells it stands over on the table being looked at.
   */
  hostOf(target: BoardSwitch): SwitchHost {
    const host: ObjectNode | null = target.parent;
    const grid = this.grid();
    if (!host) return { name: '', cells: NO_CELLS, storey: 1 };
    const name = switchHostSaidNameOf(host);
    const placed = host instanceof TableTrigger || host instanceof TabletopObject;
    return { name, cells: grid && placed ? switchHostCells(host, grid) : NO_CELLS, storey: this.storeyOfHost(host) };
  }

  /** The storey what a switch sits on is of, as it says, or stands on, as a piece does. */
  private storeyOfHost(host: ObjectNode): number {
    if (host instanceof TableTrigger || host instanceof Terrain) return storeyOf(host);
    return host instanceof TabletopObject ? this.storeys.storeyOf(host) : 1;
  }

  /** Why this seat may not press the switch just now, or null where it may. */
  refusalFor(target: BoardSwitch, options: SwitchPressOptions = {}): SwitchRefusal | null {
    const definition = target.def;
    const character = this.presserOf(options);
    const host = this.hostOf(target);
    return pressRefusal({
      ...this.standing(target, definition, character, mySeat(), null),
      reach: definition.range > 0 && !options.approach ? this.reachOf(character, host, definition.range) : undefined,
      inSight: definition.needsSight && !options.approach ? this.sees(host) : undefined,
      trial: options.trial,
    });
  }

  /** What is asked of a switch before it goes off, however it is set off, as the room stands now. */
  private standing(
    target: BoardSwitch,
    definition: SwitchDefinition,
    character: GameCharacter | null,
    who: PressingSeat,
    saidIn: ChatTab | null
  ): SwitchPressState {
    return {
      definition,
      role: who.role,
      userId: who.userId,
      tab: this.tabOf(definition, saidIn),
      retired: target.retired,
      hasGo: switchHasGoFor(target, presserKey(character, who), this.round()),
      requirement: this.requirementFor(definition, character),
      disabled: target.isDisabled,
      guestsKeptOut: Network.authorityPeerId !== null,
    };
  }

  /**
   * The tab a switch speaks into: the one it names, else the one the line that set it off was said in,
   * else the one open on this seat.
   */
  tabOf(definition: SwitchDefinition, saidIn: ChatTab | null): ChatTab | null {
    if (!saidIn) return this.macro.currentTab(definition.tab);
    const named = definition.tab ? this.objectStore.get(definition.tab) : null;
    return named instanceof ChatTab ? named : saidIn;
  }

  /**
   * Presses the pressed ground under a point of the table, where there is any this seat is shown on a
   * cell the fog does not hide from it (see `VisionService.isCellShown`), and answers how it went; null
   * where there is none to press.
   *
   * Where two stretches overlap, the one laid last is pressed, which is the one drawn on top.
   * Ground that gives itself away is shown to the room by being pressed, as a trap is by going off.
   */
  async pressGroundAt(x: number, y: number, options: SwitchPressOptions = {}): Promise<SwitchPressAnswer | null> {
    const held = this.groundSwitchAt(x, y);
    return held ? this.pressAnswering(held, options) : null;
  }

  /** Presses the switch, and answers how it went along with the switch itself, as {@link press} does. */
  async pressAnswering(target: BoardSwitch, options: SwitchPressOptions = {}): Promise<SwitchPressAnswer> {
    return { outcome: await this.press(target, options), target };
  }

  /**
   * The words a press turned away is told in: the switch's own, where the master wrote some for what
   * it asks for and that is why, and the usual words for the reason otherwise.
   */
  refusalWords(refusal: Exclude<SwitchPressOutcome, 'pressed'>, target: BoardSwitch | null): string {
    const own = refusal === 'unmet' ? (target?.def.refusal.trim() ?? '') : '';
    return own || this.t(`feature.boardSwitch.refused.${refusal}`);
  }

  /**
   * The switch of the pressed ground under a point of the table that {@link pressGroundAt} would
   * press, or null where there is none.
   */
  groundSwitchAt(x: number, y: number): BoardSwitch | null {
    const grid = this.grid();
    if (!grid) return null;
    const cell = cellIndexAt(grid, x, y);
    if (cell < 0 || !this.vision.isCellShown(grid, cell)) return null;
    const { col, row } = cellColRow(grid, cell);
    const storey = this.storeys.storeySeenAt(x, y);
    const ground = this.triggers
      .shown()
      .filter((trigger) => trigger.pressSwitch?.isPressable && storeyOf(trigger) === storey && trigger.covers(col, row))
      .pop();
    return ground?.pressSwitch ?? null;
  }

  /**
   * Presses the switch, and answers once everything it does has been done or turned away. Pressed
   * ground that gives itself away is shown to the room by a press, as a trap is by going off; the
   * master trying it out gives nothing away.
   */
  async press(target: BoardSwitch, options: SwitchPressOptions = {}): Promise<SwitchPressOutcome> {
    const key = target.identifier;
    const now = Date.now();
    if (this.running.has(key)) return 'busy';
    if (now - (this.pressedAt.get(key) ?? -Infinity) < SWITCH_COOLDOWN_MS) return 'busy';
    const refusal = this.refusalFor(target, options);
    if (refusal) return refusal;

    this.pressedAt.set(key, now);
    const character = this.presserOf(options);
    await this.goAsAsked(target, {
      trial: options.trial === true,
      character,
      who: mySeat(),
      chain: [],
      saidIn: null,
    });
    return 'pressed';
  }

  /** What settles once a switch is done going, or undefined for one that is not. */
  goingOn(target: BoardSwitch): Promise<void> | undefined {
    return this.running.get(target.identifier);
  }

  /**
   * Has a switch that is not going go off for a line it listens for, as whoever said the line, and
   * answers once everything it does has been done or turned away. It is held to whether it works, to its
   * count and to what it asks of the room and of the piece, and to nothing about where the piece stands
   * or what it sees; one just pressed goes off all the same.
   */
  async hear(target: BoardSwitch, hearing: SwitchHearing): Promise<SwitchPressOutcome> {
    const definition = target.def;
    const { character, who, saidIn } = hearing;
    const refusal = pressRefusal({
      ...this.standing(target, definition, character, who, saidIn),
      heard: listsHeardFor(hearing.words(definition.heard), [...definition.actions, ...definition.offActions]).flat(),
    });
    if (refusal) return refusal;
    await this.goAsAsked(target, { ...hearing, trial: false });
    return 'pressed';
  }

  /**
   * Takes what the switch asks for from the sheet of the piece that sets it off, does what the switch
   * does, and shows the room ground that gives itself away; a trial does the second alone.
   */
  private async goAsAsked(target: BoardSwitch, going: SwitchGoing): Promise<void> {
    if (!going.trial) this.history.quietly(() => this.useUp(target.def, going.character));
    await this.goThrough(target, going);
    const ground = target.parent;
    if (!going.trial && ground instanceof TableTrigger && ground.reveals && !ground.found) ground.found = true;
  }

  /**
   * Does what a switch does, set off as given, that already let through: writes it down and turns it
   * over first, then does what it does as it stands, and takes away what it sits on last where it was
   * asked to.
   */
  private async goThrough(target: BoardSwitch, going: SwitchGoing): Promise<void> {
    const key = target.identifier;
    const { trial, character, who, saidIn } = going;
    let settle = (): void => {};
    this.running.set(key, new Promise<void>((resolve) => (settle = resolve)));
    const definition = target.def;
    const goingOff = definition.flow === 'toggle' && target.isOn;
    if (!trial && (definition.flow !== 'toggle' || goingOff)) {
      spendSwitch(target, presserKey(character, who), this.round());
    }
    if (definition.flow === 'toggle') target.on = !goingOff;
    const usual = goingOff ? definition.offActions : definition.actions;
    const lists = going.words ? listsHeardFor(going.words(definition.heard), usual) : [usual];
    const context: SwitchPressContext = {
      target,
      definition,
      doing: going.words ? lists.flat() : [...definition.actions, ...definition.offActions],
      trial,
      removesSelf: false,
      host: this.hostOf(target),
      tab: this.tabOf(definition, saidIn),
      character,
      who,
      saidIn,
      chain: [...going.chain, key],
      made: [],
    };
    try {
      const runner = this.runnerNow() ?? (await this.runner());
      await runner?.carryOut(lists, context);
    } finally {
      this.running.delete(key);
      settle();
    }
  }

  /**
   * Presses another switch as a press already going sets it going: as the same presser, held to
   * whether it works and to its count, and to nothing about where the presser stands or what they can
   * see. One already going, one this press has set going already, and one past the most a press may
   * set going are left alone without a word.
   */
  async pressAlong(other: BoardSwitch, context: SwitchPressContext): Promise<void> {
    if (!chainMayGoOn(context.chain, other.identifier) || this.running.has(other.identifier)) return;
    const definition = other.def;
    const presser = presserKey(context.character, context.who);
    if (other.retired || (!context.trial && other.isDisabled) || !switchDoesAnything(definition)) return;
    if (!context.trial && !switchHasGoFor(other, presser, this.round())) return;
    const { trial, character, who, saidIn, chain } = context;
    await this.goThrough(other, { trial, character, who, saidIn, chain });
  }

  /**
   * Does what a switch's countdown holds now it has run out, as the press that started it would have
   * (see `SwitchActionRunService.runOut`).
   */
  async runOut(alarm: Alarm): Promise<void> {
    const runner = this.runnerNow() ?? (await this.runner());
    await runner?.runOut(alarm);
  }

  /** Fetches what does what a switch does ahead of the first press, as the table has it once the app has started. */
  fetchRunAhead(): Promise<void> {
    return fetchRun().then(
      () => undefined,
      () => undefined
    );
  }

  /** What does what a switch does, where it has been fetched already. */
  private runnerNow(): SwitchActionRunService | null {
    return fetchedRun ? this.injector.get(fetchedRun) : null;
  }

  /**
   * Fetches what does what a switch does; null where it could not be fetched, which the presser is
   * told, and the next press tries again.
   */
  private async runner(): Promise<SwitchActionRunService | null> {
    try {
      return this.injector.get(await fetchRun());
    } catch {
      this.loadFailureNotice();
      return null;
    }
  }

  /**
   * How what a switch asks of the room's flags and of the presser's sheet stands, or nothing to ask
   * where it asks nothing.
   */
  private requirementFor(
    definition: SwitchDefinition,
    character: GameCharacter | null
  ): SwitchRequirementVerdict | undefined {
    if (definition.requires.length < 1) return undefined;
    return weighSwitchRequirements(definition.requires, this.weighingFor(character));
  }

  /** Where a switch reads the room's flags, and the sheet of the piece pressing it. */
  weighingFor(character: GameCharacter | null): SwitchWeighing {
    return {
      flag: (name) => this.flags.valueOf(name),
      sheet: character ? (name) => switchSheetValueOf(character, name)?.amount ?? null : null,
    };
  }

  /** Takes from the presser's sheet what a press of the switch uses up, as a lock takes a key. */
  private useUp(definition: SwitchDefinition, character: GameCharacter | null): void {
    if (!character) return;
    for (const requirement of definition.requires) {
      if (requirement.kind !== 'sheet' || requirement.consume < 1) continue;
      const held = switchSheetValueOf(character, requirement.name);
      if (!held) continue;
      const field = held.element.isNumberResource ? 'currentValue' : 'value';
      writeElementField(held.element, field, held.amount - requirement.consume);
    }
  }

  /** The piece pressing a switch: the one named, else the one the chat speaks as, else none. */
  private presserOf(options: SwitchPressOptions): GameCharacter | null {
    return options.presser ?? this.speaker.current();
  }

  private reachOf(character: GameCharacter | null, host: SwitchHost, range: number): SwitchReach {
    const grid = this.grid();
    if (!character || character.location.name !== 'table' || !grid || host.cells.size < 1) return 'noPiece';
    const from = pieceCellOf(grid, character, grid.sizePx);
    if (from < 0) return 'noPiece';
    // A floor lies between one and what is over it or under it, however near it is on the board.
    if (this.storeys.storeyOf(character) !== host.storey) return 'tooFar';
    return stepsToReach(grid, from, host.cells, range) === null ? 'tooFar' : 'near';
  }

  private sees(host: SwitchHost): boolean {
    const grid = this.grid();
    if (!grid || host.cells.size < 1) return true;
    return cellsInSight(host.cells, this.vision.overlayVision()?.visible ?? null);
  }

  /** The cells of the table being looked at, or null where it is not laid out in cells. */
  grid(): CellGrid | null {
    const table = this.tableSelecter.viewTable;
    if (!table || table.gridSize <= 0 || table.width <= 0 || table.height <= 0) return null;
    return cellGridOf(table.width, table.height, table.gridSize, table.gridType);
  }

  private round(): number {
    const held = this.objectStore.get<TurnState>('TurnState');
    return held instanceof TurnState ? held.round : -1;
  }
}

/** Whoever sits at this seat, as one who presses a switch. */
export function mySeat(): PressingSeat {
  return { ...seatOf(PeerCursor.myCursor), userId: PeerCursor.myUserId };
}

/** Whoever a cursor is, as one who sets a switch off; nobody for none. */
export function seatOf(cursor: PeerCursor | null | undefined): PressingSeat {
  return { userId: cursor?.userId ?? '', name: cursor?.name ?? '', role: cursor?.role ?? DEFAULT_PEER_ROLE };
}

/** Who a press is counted against: the piece pressing it, else the person. */
function presserKey(character: GameCharacter | null, who: PressingSeat): string {
  return character?.identifier ?? who.userId;
}

/** The class that does what a switch does, once fetched. */
let fetchedRun: Type<SwitchActionRunService> | null = null;
let fetchingRun: Promise<Type<SwitchActionRunService>> | null = null;

/** Fetches the code that does what a switch does, once for the app, and again where it failed. */
function fetchRun(): Promise<Type<SwitchActionRunService>> {
  fetchingRun ??= import('@axe/features/tabletop/board-switch/switch-action-run.service').then(
    (m) => (fetchedRun = m.SwitchActionRunService),
    (error: unknown) => {
      fetchingRun = null;
      throw error;
    }
  );
  return fetchingRun;
}
