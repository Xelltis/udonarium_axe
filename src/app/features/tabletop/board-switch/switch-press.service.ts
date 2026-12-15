import { inject, Injectable } from '@angular/core';
import { BattleLaunchLoaderService } from '@axe/application/battle/battle-launch-loader.service';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { RollAnswerService } from '@axe/application/dice/roll-answer.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { NamedCueService } from '@axe/application/media/named-cue.service';
import { TableBgmService } from '@axe/application/media/table-bgm.service';
import { BoardSceneLoader } from '@axe/application/tabletop/board-scene-loader';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { DoorService } from '@axe/application/tabletop/door.service';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import { TableTriggerService } from '@axe/application/tabletop/table-trigger.service';
import { TriggerFireService } from '@axe/application/tabletop/trigger-fire.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { copyPartsAlong } from '@axe/application/ui/tabletop-context-menu-actions';
import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { delay } from '@axe/core/util/delay';
import { Alarm } from '@axe/domain/alarm/alarm';
import { writeElementField } from '@axe/domain/character/alias-mate-follow';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { evaluateCharacterReferences } from '@axe/domain/chat/chat-palette';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { findByReference } from '@axe/domain/hotbar/hotbar-reference';
import { BackgroundSound } from '@axe/domain/media/background-sound';
import { Jukebox } from '@axe/domain/media/jukebox';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { BoardScene, sceneBgmOf } from '@axe/domain/scene/board-scene';
import { BoardSwitch, resetSwitch, spendSwitch, switchHasGoFor } from '@axe/domain/tabletop/board-switch/board-switch';
import { chainMayGoOn, switchNamedBy } from '@axe/domain/tabletop/board-switch/switch-chain';
import {
  clampSwitchSpawn,
  everySwitchAction,
  SwitchAction,
  SwitchDefinition,
  switchDoesAnything,
  SwitchDoor,
  SwitchSpawn,
  SwitchTableSetting,
  SwitchTargetRef,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchOther } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { middleCellOf, switchHostCells, switchHostSaidNameOf } from '@axe/domain/tabletop/board-switch/switch-host';
import {
  drawSwitchLot,
  SwitchChoice,
  SwitchRandom,
  SwitchTimer,
} from '@axe/domain/tabletop/board-switch/switch-nested-action';
import { pressRefusal, SwitchReach, SwitchRefusal } from '@axe/domain/tabletop/board-switch/switch-press-rules';
import { stepsToReach } from '@axe/domain/tabletop/board-switch/switch-reach';
import {
  SwitchRequirementVerdict,
  SwitchRollTest,
  SwitchTest,
  SwitchWeighing,
  weighSwitchRequirements,
  weighSwitchTest,
} from '@axe/domain/tabletop/board-switch/switch-requirement';
import { switchSheetValueOf } from '@axe/domain/tabletop/board-switch/switch-sheet';
import { MAX_SWITCH_TIMERS, switchActionAt, switchActionPath } from '@axe/domain/tabletop/board-switch/switch-timer';
import { cellColRow, CellGrid, cellGridOf, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { cellsInSight } from '@axe/domain/tabletop/ground-in-sight';
import { gatherSpotsAround } from '@axe/domain/tabletop/move/gather-cells';
import { occupiedCells } from '@axe/domain/tabletop/move/occupied-cells';
import { pieceCellOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { SwitchChoiceService } from '@axe/features/tabletop/board-switch/switch-choice.service';
import { SwitchNoticeService } from '@axe/features/tabletop/board-switch/switch-notice.service';
import { SwitchRoomActionsService } from '@axe/features/tabletop/board-switch/switch-room-actions.service';
import {
  SwitchTableActionsService,
  SwitchTablePress,
} from '@axe/features/tabletop/board-switch/switch-table-actions.service';
import { SwitchTimerService } from '@axe/features/tabletop/board-switch/switch-timer.service';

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
}

interface PressContext {
  target: BoardSwitch;
  definition: SwitchDefinition;
  /** Whether the master is trying it out, which leaves the thing it sits on standing. */
  trial: boolean;
  /** Whether it has been asked to take away the thing it sits on once it is done. */
  removesSelf: boolean;
  host: SwitchHost;
  tab: ChatTab | null;
  /** The piece the presser is speaking as, or null where they speak as themselves. */
  character: GameCharacter | null;
  /** The switches this press has set going so far, the one pressed first, in the order they went. */
  chain: readonly string[];
  /** The pieces this press has set down so far, which a later action may put in the turn order. */
  made: GameCharacter[];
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
 */
@Injectable({ providedIn: 'root' })
export class SwitchPressService {
  private readonly macro = inject(CharacterMacroService);
  private readonly chat = inject(ChatMessageService);
  private readonly speaker = inject(ChatSpeakerService);
  private readonly cues = inject(NamedCueService);
  private readonly vision = inject(VisionService);
  private get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }
  private readonly objectStore = inject(ObjectStore);
  private readonly triggers = inject(TableTriggerService);
  private readonly concealment = inject(ConcealmentService);
  private readonly doors = inject(DoorService);
  private readonly fire = inject(TriggerFireService);
  private readonly images = inject(ImageStorage);
  private readonly audios = inject(AudioStorage);
  private readonly tableBgm = inject(TableBgmService);
  private readonly boardScenes = inject(BoardSceneLoader);
  private readonly battle = inject(BattleLaunchLoaderService);
  private readonly notices = inject(SwitchNoticeService);
  private readonly flags = inject(SwitchFlagService);
  private readonly rolls = inject(RollAnswerService);
  private readonly choices = inject(SwitchChoiceService);
  private readonly tableActions = inject(SwitchTableActionsService);
  private readonly roomActions = inject(SwitchRoomActionsService);
  private readonly timers = inject(SwitchTimerService);
  private readonly t = inject(TRANSLATE_FN);

  private readonly running = new Set<string>();
  private readonly pressedAt = new Map<string, number>();

  /**
   * What the switch sits on: its name as a line said as it gives it (`switchHostSaidNameOf`), and the
   * cells it stands over on the table being looked at.
   */
  hostOf(target: BoardSwitch): SwitchHost {
    const host: ObjectNode | null = target.parent;
    const grid = this.grid();
    if (!host) return { name: '', cells: NO_CELLS };
    const name = switchHostSaidNameOf(host);
    const placed = host instanceof TableTrigger || host instanceof TabletopObject;
    return { name, cells: grid && placed ? switchHostCells(host, grid) : NO_CELLS };
  }

  /** Why this seat may not press the switch just now, or null where it may. */
  refusalFor(target: BoardSwitch, options: SwitchPressOptions = {}): SwitchRefusal | null {
    const definition = target.def;
    const character = this.presserOf(options);
    const host = this.hostOf(target);
    return pressRefusal({
      definition,
      role: PeerCursor.myRole,
      tab: this.macro.currentTab(definition.tab),
      retired: target.retired,
      hasGo: switchHasGoFor(target, this.presserKey(character), this.round()),
      reach: definition.range > 0 && !options.approach ? this.reachOf(character, host, definition.range) : undefined,
      inSight: definition.needsSight && !options.approach ? this.sees(host) : undefined,
      requirement: this.requirementFor(definition, character),
      disabled: target.isDisabled,
      trial: options.trial,
      guestsKeptOut: Network.authorityPeerId !== null,
    });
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
    const ground = this.triggers
      .shown()
      .filter((trigger) => trigger.pressSwitch && !trigger.pressSwitch.retired && trigger.covers(col, row))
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
    if (!options.trial) this.useUp(target.def, character);
    await this.goThrough(target, options.trial === true, character, []);
    const ground = target.parent;
    if (!options.trial && ground instanceof TableTrigger && ground.reveals && !ground.found) ground.found = true;
    return 'pressed';
  }

  /**
   * Does what a switch does, as pressed by the piece given, a press already let through: writes it
   * down and turns it over first, then does what it does as it stands, and takes away what it sits
   * on last where it was asked to.
   */
  private async goThrough(
    target: BoardSwitch,
    trial: boolean,
    character: GameCharacter | null,
    chain: readonly string[]
  ): Promise<void> {
    const key = target.identifier;
    this.running.add(key);
    const definition = target.def;
    const goingOff = definition.flow === 'toggle' && target.isOn;
    if (!trial && (definition.flow !== 'toggle' || goingOff)) {
      spendSwitch(target, this.presserKey(character), this.round());
    }
    if (definition.flow === 'toggle') target.on = !goingOff;
    const context: PressContext = {
      target,
      definition,
      trial,
      removesSelf: false,
      host: this.hostOf(target),
      tab: this.macro.currentTab(definition.tab),
      character,
      chain: [...chain, key],
      made: [],
    };
    try {
      await this.runList(goingOff ? definition.offActions : definition.actions, context);
      if (context.removesSelf && !context.trial) this.removeHost(target);
    } finally {
      this.running.delete(key);
    }
  }

  /** Does a list of actions in order, each after the wait written on it but the first. */
  private async runList(actions: readonly SwitchAction[], context: PressContext): Promise<void> {
    for (const [order, action] of actions.entries()) {
      if (order > 0 && action.delayMs > 0) await delay(action.delayMs);
      try {
        await this.run(action, context);
      } catch {
        // One thing going wrong is no reason to leave the rest of the switch undone.
        this.notices.showAtPointer(
          this.t('feature.boardSwitch.actionFailed', { kind: this.t(`feature.boardSwitch.kind.${action.kind}`) })
        );
      }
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
  private weighingFor(character: GameCharacter | null): SwitchWeighing {
    return {
      flag: (name) => this.flags.valueOf(name),
      sheet: character ? (name) => switchSheetValueOf(character, name)?.amount ?? null : null,
    };
  }

  /**
   * Whether what a branch asks holds: a roll the dice bot calls a success, or a flag or a value on
   * the presser's sheet that stands as asked against its number.
   */
  private async passes(test: SwitchTest, context: PressContext): Promise<boolean> {
    if (test.kind === 'roll') return this.rollPasses(test, context);
    return weighSwitchTest(test, this.weighingFor(context.character)) === 'met';
  }

  /**
   * Rolls what a branch asks as the presser's piece, or as the presser where they press as nobody,
   * into the switch's tab and under its dice bot, and waits for the dice. It passes where the dice
   * bot calls the roll a success or better. A roll that names no target, a line the dice bot does
   * not roll, and a roll nothing answers fail; what does not roll is not said.
   */
  private async rollPasses(test: SwitchRollTest, context: PressContext): Promise<boolean> {
    const formula = test.formula.trim();
    const { tab, character, definition } = context;
    if (formula.length < 1 || !tab) return false;
    const line = test.secret ? `S${formula}` : formula;
    const gameType = definition.gameType || undefined;
    const gameSystem = await this.macro.gameSystemFor(character, gameType);
    if (!DiceBot.rollsUnder(gameSystem, line)) return false;
    const answer = await this.rolls.sendAndHear(() =>
      character
        ? this.macro.sendAsCharacter(character, line, { tab, gameSystem, mastersWords: true })
        : this.macro.sendAsSelf(line, { tab, gameType, mastersWords: true })
    );
    const outcome = answer?.rollDetail?.outcome;
    return outcome === 'success' || outcome === 'critical';
  }

  /**
   * Draws one of the lots, the heavier the likelier, tells the master which it was, or the room
   * where the switch says so, and does what it holds.
   */
  private async draw(action: SwitchRandom, context: PressContext): Promise<void> {
    const drawn = drawSwitchLot(action.lots, Math.random());
    if (drawn < 0) return;
    const line = this.t('feature.boardSwitch.drawn', {
      name: this.hostName(context) || this.t('feature.boardSwitch.unlabeled'),
      index: drawn + 1,
      count: action.lots.length,
    });
    if (context.tab) {
      const tab = context.tab;
      if (action.announce) this.chat.asMastersWords(() => this.chat.sendSystemMessageToTab(tab, line));
      else this.chat.sendSecretSystemMessageToTab(tab, line);
    }
    await this.runList(action.lots[drawn].actions, context);
  }

  /**
   * Puts the question to the presser on their own screen and does what the button they choose
   * holds, telling the room which they chose where the switch says so. Closing the box does nothing.
   */
  private async ask(action: SwitchChoice, context: PressContext): Promise<void> {
    if (action.options.length < 1) return;
    const labels = action.options.map(
      (option, index) => option.label.trim() || this.t('feature.boardSwitch.choiceNumbered', { index: index + 1 })
    );
    const chosen = await this.choices.ask({
      title: this.hostName(context) || this.t('feature.boardSwitch.unlabeled'),
      prompt: action.prompt.trim(),
      labels,
    });
    if (chosen === null) return;
    if (action.announce && context.tab) {
      const tab = context.tab;
      const line = this.t('feature.boardSwitch.chose', { name: this.presserName(context), label: labels[chosen] });
      this.chat.asMastersWords(() => this.chat.sendSystemMessageToTab(tab, line));
    }
    await this.runList(action.options[chosen].actions, context);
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

  /**
   * Does to another switch what one says: presses it as the presser pressing this one, stops it
   * working, lets it work again, or forgets its presses.
   *
   * A switch pressed this way is held to whether it works and to its count, and to nothing about
   * where the presser stands or what they can see. One already going, one this press has set going
   * already, and one past the most a press may set going are left alone without a word, as is a
   * switch nothing answers to.
   */
  private async workOther(action: SwitchOther, context: PressContext): Promise<void> {
    const other = switchNamedBy(this.objectStore.getObjects<BoardSwitch>(BoardSwitch), action.target);
    if (!other) return;
    switch (action.move) {
      case 'disable':
      case 'enable': {
        const disabled = action.move === 'disable';
        if (other.isDisabled !== disabled) other.disabled = disabled;
        return;
      }
      case 'reset':
        resetSwitch(other);
        return;
      case 'press': {
        if (!chainMayGoOn(context.chain, other.identifier) || this.running.has(other.identifier)) return;
        const definition = other.def;
        const presser = this.presserKey(context.character);
        if (other.retired || (!context.trial && other.isDisabled) || !switchDoesAnything(definition)) return;
        if (!context.trial && !switchHasGoFor(other, presser, this.round())) return;
        await this.goThrough(other, context.trial, context.character, context.chain);
        return;
      }
    }
  }

  /**
   * Takes away the thing the switch sits on, last of all.
   *
   * Painted ground belongs to the master's map, so it is put away instead, out of sight of all but
   * the master, where the map editor can find it again. A piece goes to the graveyard, as taking it
   * off the table from its menu sends it. Anything else goes from the table, switch and all.
   */
  private removeHost(target: BoardSwitch): void {
    const host = target.parent;
    if (host instanceof TableTrigger) target.retired = true;
    else if (host instanceof GameCharacter) host.setLocation('graveyard');
    else if (host instanceof TabletopObject) host.destroy();
  }

  private async run(action: SwitchAction, context: PressContext): Promise<void> {
    switch (action.kind) {
      case 'say':
        await this.say(action.text, context);
        return;
      case 'secret':
        this.keepBack(action.text, action.to, context);
        return;
      case 'sound':
        this.cues.playSound(action.name);
        return;
      case 'effect':
        this.cues.playEffect(action.name, context.character ? [context.character] : []);
        return;
      case 'cutIn':
        this.cues.launchCutIn(action.name);
        return;
      case 'reveal': {
        const found = this.concealment.find(action.target, this.concealment.concealed());
        if (found) this.concealment.revealByHand(found);
        return;
      }
      case 'conceal': {
        const found = this.concealment.find(action.target, this.concealment.concealable());
        if (found) this.concealment.conceal(found);
        return;
      }
      case 'door':
        this.workDoor(action);
        return;
      case 'removeSelf':
        context.removesSelf = true;
        return;
      case 'spawn':
        this.spawn(action, context);
        return;
      case 'showTable': {
        const table = this.tableNamed(action.table);
        if (!table) return;
        const switched = table.identifier !== this.tableSelecter.viewTableIdentifier;
        emitSelectGameTable({ identifier: table.identifier });
        // A switch that sets the music itself has the last word on it.
        if (switched && !setsMusic(context.definition)) this.tableBgm.playFor(table);
        return;
      }
      case 'scene': {
        const scene = findByReference(BoardScene.all(), action.scene.identifier, action.scene.name.trim())?.thing;
        const scenes = scene ? await this.boardScenes.load() : null;
        if (scene && scenes) scenes.apply(scene, { bgm: !action.keepBgm, trusted: true });
        return;
      }
      case 'carry': {
        const piece = context.character;
        if (!piece || piece.location.name !== 'table') return;
        const named = action.table.identifier.length > 0 || action.table.name.trim().length > 0;
        this.fire.carryTo(
          piece,
          action.col,
          action.row,
          named ? this.tableNamed(action.table) : this.tableSelecter.viewTable
        );
        return;
      }
      case 'tableSetting':
        this.changeTable(action);
        return;
      case 'battle':
        (await this.battle.load())?.playLineup(context.character, 'everywhere');
        return;
      case 'switch':
        await this.workOther(action, context);
        return;
      case 'flag':
        this.flags.change(action.name, action.move, action.value);
        return;
      case 'branch':
        await this.runList((await this.passes(action.test, context)) ? action.then : action.otherwise, context);
        return;
      case 'random':
        await this.draw(action, context);
        return;
      case 'choice':
        await this.ask(action, context);
        return;
      case 'area':
        await this.tableActions.strike(action, this.tablePress(context));
        return;
      case 'move':
        this.tableActions.move(action, this.tablePress(context));
        return;
      case 'deal':
        this.tableActions.deal(action, this.tablePress(context));
        return;
      case 'handout':
        this.tableActions.showHandout(action, this.tablePress(context));
        return;
      case 'clock':
        this.roomActions.setClock(action);
        return;
      case 'focus':
        this.tableActions.focus(action, this.tablePress(context));
        return;
      case 'turn':
        await this.roomActions.turn(action, context.character, context.made);
        return;
      case 'timer':
        this.startTimer(action, context);
        return;
      case 'timerStop':
        this.timers.stop(action.title);
        return;
      case 'unknown':
        return;
    }
  }

  /**
   * Starts a countdown, kept with where it stands in the switch, the piece that pressed and whether the
   * master was trying it out, so the seat that does what it holds when it runs out does it as this
   * press would have. The presser is told where the room already runs as many as it may.
   */
  private startTimer(action: SwitchTimer, context: PressContext): void {
    const path = switchActionPath(context.definition, action);
    if (!path) return;
    const started = this.timers.start(action, this.timerTitle(action, context), {
      switchIdentifier: context.target.identifier,
      path,
      presser: context.character?.identifier ?? '',
      trial: context.trial,
    });
    if (!started) this.notices.showAtPointer(this.t('feature.boardSwitch.timersFull', { max: MAX_SWITCH_TIMERS }));
  }

  /** The title a countdown goes by: its own, else the name the switch goes by. */
  private timerTitle(action: SwitchTimer, context: PressContext): string {
    return action.title.trim() || this.hostName(context);
  }

  /**
   * Does what a switch's countdown holds now it has run out, as the press that started it would have:
   * as the piece that pressed it where it is still in the room, trying the switch out where the master
   * was, and taking away what the switch sits on last where it is asked to. Nothing is done where the
   * switch is gone, or no longer holds that countdown where it stood.
   */
  async runOut(alarm: Alarm): Promise<void> {
    const target = this.objectStore.get(alarm.switchIdentifier);
    if (!(target instanceof BoardSwitch)) return;
    const definition = target.def;
    const timer = switchActionAt(definition, alarm.switchPath);
    if (timer?.kind !== 'timer') return;
    const presser = this.objectStore.get(alarm.switchPresser);
    const context: PressContext = {
      target,
      definition,
      trial: alarm.switchTrial === true,
      removesSelf: false,
      host: this.hostOf(target),
      tab: this.macro.currentTab(definition.tab),
      character: presser instanceof GameCharacter ? presser : null,
      chain: [target.identifier],
      made: [],
    };
    if (this.timerTitle(timer, context) !== alarm.alarmTitle) return;
    await this.runList(timer.actions, context);
    if (context.removesSelf && !context.trial) this.removeHost(target);
  }

  /** What the actions that work on the table and its pieces are told of a press. */
  private tablePress(context: PressContext): SwitchTablePress {
    const host = context.target.parent;
    return {
      presser: context.character,
      host: host instanceof TabletopObject || host instanceof TableTrigger ? host : null,
      hostCells: context.host.cells,
      grid: this.grid(),
      tab: context.tab,
      gameType: context.definition.gameType,
      presserName: this.presserName(context),
      switchName: this.hostName(context),
    };
  }

  private async say(text: string, context: PressContext): Promise<void> {
    const line = text.trim();
    if (line.length < 1 || !context.tab) return;
    const { definition, character, tab } = context;
    // A switch's lines are the game master's words, whoever presses it: only a master makes switches.
    const options = { tab, gameType: definition.gameType || undefined, mastersWords: true };
    switch (definition.speaker) {
      case 'presser':
        if (character) await this.macro.sendAsCharacter(character, line, options);
        else await this.macro.sendAsSelf(line, options);
        return;
      case 'host':
        await this.macro.sendAsNamed(this.hostName(context), line, character, options);
        return;
      case 'system':
        this.chat.asMastersWords(() => this.chat.sendSystemMessageToTab(tab, line));
        return;
    }
  }

  /**
   * Opens, shuts or turns the door a switch names, as the master's mechanism does (see
   * `DoorService.setOpenByMechanism`): locked or not, shown to the presser or not.
   *
   * The door is found by where it was chosen anywhere in the room, else by its name, and is worked
   * only where it is still a door standing on the table being looked at. One put out of sight, taken
   * away or made into something else is left alone without a word, as a thing a reveal or a conceal
   * cannot find is.
   */
  private workDoor(action: SwitchDoor): void {
    const table = this.tableSelecter.viewTable;
    const terrains = this.objectStore.getObjects<Terrain>(Terrain);
    const door = findByReference(terrains, action.target.identifier, action.target.name.trim())?.thing;
    if (!table || !door || !door.isDoor || door.parent !== table) return;
    if (action.move === 'toggle') this.doors.toggleByMechanism(door);
    else this.doors.setOpenByMechanism(door, action.move === 'open');
  }

  /** The table a switch names, by where it was chosen, else by its name. */
  private tableNamed(ref: SwitchTargetRef): GameTable | null {
    const tables = this.objectStore.getObjects<GameTable>(GameTable);
    return findByReference(tables, ref.identifier, ref.name.trim())?.thing ?? null;
  }

  /**
   * Changes the table being looked at: its darkness and fog, the picture laid on it, the music and the
   * ambient sounds.
   *
   * The music is stopped before anything is put on, so a switch can end one piece and start another,
   * and the ambient sounds it does not name are stopped where it says so (`BackgroundSound.putOn`). A
   * picture, a track or a sound named by something the room no longer has is left as it was.
   */
  private changeTable(action: SwitchTableSetting): void {
    const table = this.tableSelecter.viewTable;
    if (table && action.darkness !== 'keep') table.darknessEnabled = action.darkness === 'on';
    if (table && action.fog !== 'keep') table.fogEnabled = action.fog === 'on';
    const image = this.fileNamed(action.image, this.images.images, (identifier) => this.images.get(identifier));
    if (table && image) table.imageIdentifier = image.identifier;
    const sounds = action.bgs.flatMap(
      (ref) => this.fileNamed(ref, this.audios.audios, (identifier) => this.audios.get(identifier)) ?? []
    );
    BackgroundSound.putOn(
      sounds.map((sound) => sound.identifier),
      action.bgsStop
    );
    const jukebox = this.objectStore.get<Jukebox>('Jukebox');
    if (!jukebox) return;
    if (action.bgmStop) jukebox.stop();
    const track = this.fileNamed(action.bgm, this.audios.audios, (identifier) => this.audios.get(identifier));
    if (track) jukebox.play(track.identifier, true);
  }

  private fileNamed<T extends { identifier: string; name: string }>(
    ref: SwitchTargetRef,
    all: readonly T[],
    byIdentifier: (identifier: string) => T | null
  ): T | null {
    if (ref.identifier.length > 0) {
      const held = byIdentifier(ref.identifier);
      if (held) return held;
    }
    const name = ref.name.trim();
    if (name.length < 1) return null;
    const named = all.filter((file) => file.name.trim() === name);
    return named.length === 1 ? named[0] : null;
  }

  /**
   * Sets down copies of a piece round the switch, or round the presser's piece, nearest first.
   *
   * Ground something is already standing on is passed over, and a copy that finds no room within
   * reach is not made at all rather than piled onto somebody. The piece copied stays where it is. The
   * copies set down are kept with the press, for a later action of it to put in the turn order.
   *
   * Each copy is stood on the table as soon as it is made. A copy starts wherever the template is,
   * which is usually the graveyard, and the numbering a copy is named by passes over the graveyard,
   * so copies left there until all were made would every one of them take the same number.
   */
  private spawn(action: SwitchSpawn, context: PressContext): void {
    const grid = this.grid();
    const table = this.tableSelecter.viewTable;
    const characters = this.objectStore.getObjects<GameCharacter>(GameCharacter);
    const template = findByReference(characters, action.target.identifier, action.target.name.trim())?.thing;
    if (!grid || !table || !template) return;
    const start = this.spawnStart(grid, action, context);
    if (start < 0) return;
    const copies = Array.from({ length: clampSwitchSpawn(action.count) }, () => {
      const copy = template.clone();
      copy.location = { name: 'table', x: copy.location.x, y: copy.location.y };
      return copy;
    });
    const spots = gatherSpotsAround(grid, grid.sizePx, start, copies, occupiedCells(grid, characters, ''));
    const placed = new Set<GameCharacter>();
    for (const spot of spots) {
      spot.character.location = { name: 'table', x: spot.x, y: spot.y };
      placed.add(spot.character);
      copyPartsAlong(template, spot.character);
    }
    for (const copy of copies) if (!placed.has(copy)) copy.destroy();
    context.made.push(...placed);
  }

  /** The cell copies gather round: the middle of what the switch sits on, or the presser's piece. */
  private spawnStart(grid: CellGrid, action: SwitchSpawn, context: PressContext): number {
    const piece = context.character;
    if (action.place === 'presser' && piece && piece.location.name === 'table') {
      const cell = pieceCellOf(grid, piece, grid.sizePx);
      if (cell >= 0) return cell;
    }
    return middleCellOf(grid, context.host.cells);
  }

  /**
   * Writes a line the room sees only as kept back.
   *
   * Sent from the presser, it is the presser's to read and the master's; sent from nobody in
   * particular, it is the master's alone, which is how painted ground keeps its quiet lines.
   */
  private keepBack(text: string, to: 'presser' | 'master', context: PressContext): void {
    const line = text.trim();
    if (line.length < 1 || !context.tab) return;
    const filled = context.character ? evaluateCharacterReferences(line, context.character).text : line;
    const from = to === 'presser' ? Network.peerContext.userId : undefined;
    this.chat.sendSecretSystemMessageToTab(context.tab, filled, from);
  }

  private hostName(context: PressContext): string {
    return context.host.name.trim() || context.definition.label.trim();
  }

  /** The name the presser goes by in the chat: their piece's, as the room is shown it, else their own. */
  private presserName(context: PressContext): string {
    return context.character ? saidNameOf(context.character) : (PeerCursor.myCursor?.name ?? '');
  }

  /** The piece pressing a switch: the one named, else the one the chat speaks as, else none. */
  private presserOf(options: SwitchPressOptions): GameCharacter | null {
    return options.presser ?? this.speaker.current();
  }

  /** Who a press is counted against: the piece pressing it, else the person. */
  private presserKey(character: GameCharacter | null): string {
    return character?.identifier ?? PeerCursor.myCursor?.userId ?? '';
  }

  private reachOf(character: GameCharacter | null, host: SwitchHost, range: number): SwitchReach {
    const grid = this.grid();
    if (!character || character.location.name !== 'table' || !grid || host.cells.size < 1) return 'noPiece';
    const from = pieceCellOf(grid, character, grid.sizePx);
    if (from < 0) return 'noPiece';
    return stepsToReach(grid, from, host.cells, range) === null ? 'tooFar' : 'near';
  }

  private sees(host: SwitchHost): boolean {
    const grid = this.grid();
    if (!grid || host.cells.size < 1) return true;
    return cellsInSight(host.cells, this.vision.overlayVision()?.visible ?? null);
  }

  private grid(): CellGrid | null {
    const table = this.tableSelecter.viewTable;
    if (!table || table.gridSize <= 0 || table.width <= 0 || table.height <= 0) return null;
    return cellGridOf(table.width, table.height, table.gridSize, table.gridType);
  }

  private round(): number {
    const held = this.objectStore.get<TurnState>('TurnState');
    return held instanceof TurnState ? held.round : -1;
  }
}

/** Whether a switch puts music on or stops it itself, which a table it shows then leaves to it. */
function setsMusic(definition: SwitchDefinition): boolean {
  return everySwitchAction([...definition.actions, ...definition.offActions]).some((action) => {
    if (action.kind === 'tableSetting') {
      return action.bgmStop || action.bgm.identifier.length > 0 || action.bgm.name.trim().length > 0;
    }
    if (action.kind !== 'scene' || action.keepBgm) return false;
    const scene = findByReference(BoardScene.all(), action.scene.identifier, action.scene.name)?.thing;
    return scene ? sceneBgmOf(scene) !== null : false;
  });
}
