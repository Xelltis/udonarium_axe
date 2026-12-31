import { inject, Injectable } from '@angular/core';
import { BattleLaunchLoaderService } from '@axe/application/battle/battle-launch-loader.service';
import { CharacterMacroService, MacroSendOptions } from '@axe/application/chat/character-macro.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { RollAnswerService } from '@axe/application/dice/roll-answer.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { NamedCueService } from '@axe/application/media/named-cue.service';
import { TableBgmService } from '@axe/application/media/table-bgm.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { BoardSceneLoader } from '@axe/application/tabletop/board-scene-loader';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { DoorService } from '@axe/application/tabletop/door.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { StoreyRoomService } from '@axe/application/tabletop/storey-room.service';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import { TriggerFireService } from '@axe/application/tabletop/trigger-fire.service';
import { copyPartsAlong } from '@axe/application/ui/tabletop-context-menu-actions';
import { emitSelectGameTable, type SaidTrail } from '@axe/core/event/domain-events';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { delay } from '@axe/core/util/delay';
import { Alarm } from '@axe/domain/alarm/alarm';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import type { ChatMessage } from '@axe/domain/chat/chat-message';
import { evaluateCharacterReferences } from '@axe/domain/chat/chat-palette';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { findByReference } from '@axe/domain/hotbar/hotbar-reference';
import { BackgroundSound } from '@axe/domain/media/background-sound';
import { Jukebox } from '@axe/domain/media/jukebox';
import { BoardScene, sceneBgmOf } from '@axe/domain/scene/board-scene';
import { BoardSwitch, resetSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { holdsOnlyShell } from '@axe/domain/tabletop/board-switch/concealed-place';
import { switchNamedBy } from '@axe/domain/tabletop/board-switch/switch-chain';
import { copyCellsAround, shiftBetweenCells, shiftThing } from '@axe/domain/tabletop/board-switch/switch-copy';
import {
  clampSwitchSpawn,
  everySwitchAction,
  SwitchAction,
  SwitchDefinition,
  SwitchDoor,
  SwitchReveal,
  SwitchSpawn,
  SwitchSpawnPlace,
  SwitchTableSetting,
  SwitchTargetRef,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchOther } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { middleCellOf, switchHostCells } from '@axe/domain/tabletop/board-switch/switch-host';
import {
  drawSwitchLot,
  SwitchChoice,
  SwitchRandom,
  SwitchTimer,
} from '@axe/domain/tabletop/board-switch/switch-nested-action';
import { SwitchRollTest, SwitchTest, weighSwitchTest } from '@axe/domain/tabletop/board-switch/switch-requirement';
import { MAX_SWITCH_TIMERS, switchActionAt, switchActionPath } from '@axe/domain/tabletop/board-switch/switch-timer';
import { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { gatherSpotsAround } from '@axe/domain/tabletop/move/gather-cells';
import { pieceCellOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { SwitchChoiceService } from '@axe/features/tabletop/board-switch/switch-choice.service';
import { SwitchNoticeService } from '@axe/features/tabletop/board-switch/switch-notice.service';
import {
  mySeat,
  PressingSeat,
  SwitchHost,
  SwitchPressService,
} from '@axe/features/tabletop/board-switch/switch-press.service';
import { SwitchRoomActionsService } from '@axe/features/tabletop/board-switch/switch-room-actions.service';
import {
  SwitchTableActionsService,
  SwitchTablePress,
} from '@axe/features/tabletop/board-switch/switch-table-actions.service';
import { SwitchTimerService } from '@axe/features/tabletop/board-switch/switch-timer.service';

/** What a press of a switch carries along as it does what the switch does. */
export interface SwitchPressContext {
  target: BoardSwitch;
  definition: SwitchDefinition;
  /** What this going off may do: both its lists for a press, those of the words heard for a line. */
  doing: readonly SwitchAction[];
  /** Whether the master is trying it out, which leaves the thing it sits on standing. */
  trial: boolean;
  /** Whether it has been asked to take away the thing it sits on once it is done. */
  removesSelf: boolean;
  host: SwitchHost;
  tab: ChatTab | null;
  /** The piece the presser is speaking as, or null where they speak as themselves. */
  character: GameCharacter | null;
  /** Whoever set it off, who is not at this seat where it hears a line for another. */
  who: PressingSeat;
  /** The tab the line that set it off was said in, or null where a press did. */
  saidIn: ChatTab | null;
  /** The switches this press has set going so far, the one pressed first, in the order they went. */
  chain: readonly string[];
  /** The pieces this press has set down so far, which a later action may put in the turn order. */
  made: GameCharacter[];
}

/** What a countdown started for a line heard goes on with once it runs out, on the seat that started it. */
type CountdownLead = Pick<SwitchPressContext, 'who' | 'saidIn' | 'chain'>;

/**
 * Does what a switch does once a press of it has been let through (see `SwitchPressService`), on the
 * seat that pressed it.
 *
 * It is fetched the first time a switch does anything, rather than with the app, as what a switch may
 * do reaches into much of the room: the cards, the turn order, the clock, the countdowns.
 */
@Injectable({ providedIn: 'root' })
export class SwitchActionRunService {
  private readonly history = inject(TableHistoryService);
  private readonly presses = inject(SwitchPressService);
  private readonly macro = inject(CharacterMacroService);
  private readonly chat = inject(ChatMessageService);
  private readonly cues = inject(NamedCueService);
  private get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }
  private readonly objectStore = inject(ObjectStore);
  private readonly concealment = inject(ConcealmentService);
  private readonly objectChange = inject(ObjectChangeService);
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
  private readonly room = inject(StoreyRoomService);
  private readonly roomActions = inject(SwitchRoomActionsService);
  private readonly timers = inject(SwitchTimerService);
  private readonly t = inject(TRANSLATE_FN);

  /** The countdowns started for a line heard, by where they stand in the room's switches. */
  private readonly leads = new Map<string, CountdownLead>();

  /**
   * Does the lists of what a switch does one after another, each in order, as the press carried along
   * has it, then takes away what the switch sits on where a list asked for that and the master is not
   * trying it out.
   */
  async carryOut(lists: readonly (readonly SwitchAction[])[], context: SwitchPressContext): Promise<void> {
    for (const actions of lists) await this.runList(actions, context);
    if (context.removesSelf && !context.trial) this.removeHost(context.target);
  }

  /**
   * Does a list of actions in order, each after the wait written on it but the first. What a switch does
   * is not taken back with what the hand that pressed it did.
   */
  private async runList(actions: readonly SwitchAction[], context: SwitchPressContext): Promise<void> {
    for (const [order, action] of actions.entries()) {
      if (order > 0 && action.delayMs > 0) await delay(action.delayMs);
      try {
        await this.history.quietly(() => this.run(action, context));
      } catch {
        // One thing going wrong is no reason to leave the rest of the switch undone.
        this.notices.showAtPointer(
          this.t('feature.boardSwitch.actionFailed', { kind: this.t(`feature.boardSwitch.kind.${action.kind}`) })
        );
      }
    }
  }

  /**
   * Whether what a branch asks holds: a roll the dice bot calls a success, or a flag or a value on
   * the presser's sheet that stands as asked against its number.
   */
  private async passes(test: SwitchTest, context: SwitchPressContext): Promise<boolean> {
    if (test.kind === 'roll') return this.rollPasses(test, context);
    return weighSwitchTest(test, this.presses.weighingFor(context.character)) === 'met';
  }

  /**
   * Rolls what a branch asks as the presser's piece, or as the presser where they press as nobody,
   * into the switch's tab and under its dice bot, and waits for the dice. It passes where the dice
   * bot calls the roll a success or better. A roll that names no target, a line the dice bot does
   * not roll, and a roll nothing answers fail; what does not roll is not said.
   */
  private async rollPasses(test: SwitchRollTest, context: SwitchPressContext): Promise<boolean> {
    const formula = test.formula.trim();
    const { tab, character, definition } = context;
    const trail = trailOf(context);
    if (formula.length < 1 || !tab) return false;
    const line = test.secret ? `S${formula}` : formula;
    const gameType = definition.gameType || undefined;
    const gameSystem = await this.macro.gameSystemFor(character, gameType);
    if (!DiceBot.rollsUnder(gameSystem, line)) return false;
    const answer = await this.rolls.sendAndHear(() =>
      character
        ? this.macro.sendAsCharacter(character, line, { tab, gameSystem, mastersWords: true, trail })
        : this.sayAsPerson(line, { tab, gameType, mastersWords: true, trail }, context)
    );
    const outcome = answer?.rollDetail?.outcome;
    return outcome === 'success' || outcome === 'critical';
  }

  /**
   * Draws one of the lots, the heavier the likelier, tells the master which it was, or the room
   * where the switch says so, and does what it holds.
   */
  private async draw(action: SwitchRandom, context: SwitchPressContext): Promise<void> {
    const drawn = drawSwitchLot(action.lots, Math.random());
    if (drawn < 0) return;
    const line = this.t('feature.boardSwitch.drawn', {
      name: this.hostName(context) || this.t('feature.boardSwitch.unlabeled'),
      index: drawn + 1,
      count: action.lots.length,
    });
    if (context.tab) {
      const tab = context.tab;
      if (action.announce) this.sayForRoom(tab, line, context);
      else this.chat.sendSecretSystemMessageToTab(tab, line);
    }
    await this.runList(action.lots[drawn].actions, context);
  }

  /**
   * Puts the question to the presser on their own screen and does what the button they choose
   * holds, telling the room which they chose where the switch says so. Closing the box does nothing.
   */
  private async ask(action: SwitchChoice, context: SwitchPressContext): Promise<void> {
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
      this.sayForRoom(tab, line, context);
    }
    await this.runList(action.options[chosen].actions, context);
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
  private async workOther(action: SwitchOther, context: SwitchPressContext): Promise<void> {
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
      case 'press':
        await this.presses.pressAlong(other, context);
        return;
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

  private async run(action: SwitchAction, context: SwitchPressContext): Promise<void> {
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
        if (action.copy) {
          await this.revealCopies(action, context);
          return;
        }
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
        if (switched && !setsMusic(context.doing)) this.tableBgm.playFor(table);
        return;
      }
      case 'scene': {
        const scene = findByReference(BoardScene.all(), action.scene.identifier, action.scene.name.trim())?.thing;
        const scenes = scene ? await this.boardScenes.load() : null;
        if (scene && scenes) await scenes.applyForSwitch(scene, { bgm: !action.keepBgm, cast: !action.keepCast });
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
          named ? this.tableNamed(action.table) : this.tableSelecter.viewTable,
          action.height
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
      case 'progress':
        this.roomActions.moveProgress(action);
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
   * press would have. The presser is told where the room already runs as many as it may. One started
   * for a line heard is remembered on this seat with the switches that led to it and whoever said the
   * line, so that switches hearing one another do not go round for ever by way of their countdowns.
   */
  private startTimer(action: SwitchTimer, context: SwitchPressContext): void {
    const path = switchActionPath(context.definition, action);
    if (!path) return;
    const started = this.timers.start(action, this.timerTitle(action, context), {
      switchIdentifier: context.target.identifier,
      path,
      presser: context.character?.identifier ?? '',
      trial: context.trial,
    });
    if (!started) {
      this.notices.showAtPointer(this.t('feature.boardSwitch.timersFull', { max: MAX_SWITCH_TIMERS }));
      return;
    }
    const lead = leadKeyOf(context.target.identifier, path);
    const { who, saidIn, chain } = context;
    if (saidIn) this.leads.set(lead, { who, saidIn, chain });
    else this.leads.delete(lead);
  }

  /** The title a countdown goes by: its own, else the name the switch goes by. */
  private timerTitle(action: SwitchTimer, context: SwitchPressContext): string {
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
    const lead = this.leads.get(leadKeyOf(target.identifier, alarm.switchPath));
    const saidIn = lead?.saidIn ?? null;
    const context: SwitchPressContext = {
      target,
      definition,
      doing: [...definition.actions, ...definition.offActions, ...timer.actions],
      trial: alarm.switchTrial === true,
      removesSelf: false,
      host: this.presses.hostOf(target),
      tab: this.presses.tabOf(definition, saidIn),
      character: presser instanceof GameCharacter ? presser : null,
      who: lead?.who ?? mySeat(),
      saidIn,
      chain: lead?.chain ?? [target.identifier],
      made: [],
    };
    if (this.timerTitle(timer, context) !== alarm.alarmTitle) return;
    await this.carryOut([timer.actions], context);
  }

  /** What the actions that work on the table and its pieces are told of a press. */
  private tablePress(context: SwitchPressContext): SwitchTablePress {
    const host = context.target.parent;
    return {
      presser: context.character,
      host: host instanceof TabletopObject || host instanceof TableTrigger ? host : null,
      hostCells: context.host.cells,
      hostStorey: context.host.storey,
      grid: this.presses.grid(),
      tab: context.tab,
      gameType: context.definition.gameType,
      presserName: this.presserName(context),
      presserUserId: context.who.userId,
      switchName: this.hostName(context),
      trail: trailOf(context),
    };
  }

  private async say(text: string, context: SwitchPressContext): Promise<void> {
    const line = text.trim();
    if (line.length < 1 || !context.tab) return;
    const { definition, character, tab } = context;
    // A switch's lines are the game master's words, whoever presses it: only a master makes switches.
    const options = { tab, gameType: definition.gameType || undefined, mastersWords: true, trail: trailOf(context) };
    switch (definition.speaker) {
      case 'presser':
        if (character) await this.macro.sendAsCharacter(character, line, options);
        else await this.sayAsPerson(line, options, context);
        return;
      case 'host':
        await this.macro.sendAsNamed(this.hostName(context), line, character, options);
        return;
      case 'system':
        this.sayForRoom(tab, line, context);
        return;
    }
  }

  /** Says a line as whoever set the switch off, with no piece speaking: under their name where that is another seat. */
  private sayAsPerson(
    line: string,
    options: Pick<MacroSendOptions, 'tab' | 'gameType' | 'mastersWords' | 'trail'>,
    { who }: SwitchPressContext
  ): Promise<ChatMessage | null> {
    return who.userId === mySeat().userId
      ? this.macro.sendAsSelf(line, options)
      : this.macro.sendAsNamed(who.name, line, null, options);
  }

  /** Says a line in the voice of the room, which the other switches may hear. */
  private sayForRoom(tab: ChatTab, line: string, context: SwitchPressContext): void {
    this.chat.alongTrail(trailOf(context), () =>
      this.chat.asMastersWords(() => this.chat.sendSystemMessageToTab(tab, line))
    );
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
  private spawn(action: SwitchSpawn, context: SwitchPressContext): void {
    const grid = this.presses.grid();
    const table = this.tableSelecter.viewTable;
    const characters = this.objectStore.getObjects<GameCharacter>(GameCharacter);
    const template = findByReference(characters, action.target.identifier, action.target.name.trim())?.thing;
    if (!grid || !table || !template) return;
    const start = this.gatherStart(grid, action.place, context);
    if (start < 0) return;
    const copies = Array.from({ length: clampSwitchSpawn(action.count) }, () => {
      const copy = template.clone();
      copy.location = { name: 'table', x: copy.location.x, y: copy.location.y };
      return copy;
    });
    const storey = this.storeyToGatherOn(action.place, context);
    this.setOutCopies(template, copies, { grid, table, start, storey }, characters, context);
  }

  /** Stands copies of a piece round a cell of a storey, nearest first, and does away with those there is no room for. */
  private setOutCopies(
    of: GameCharacter,
    copies: readonly GameCharacter[],
    at: { readonly grid: CellGrid; readonly table: GameTable; readonly start: number; readonly storey: number },
    standing: readonly GameCharacter[],
    context: SwitchPressContext
  ): void {
    const { grid, table, start, storey } = at;
    const taken = this.room.takenOn(storey, table, grid, standing);
    const placed = new Set<GameCharacter>();
    const found = gatherSpotsAround(grid, grid.sizePx, start, copies, taken);
    for (const { carrier: copy, x, y, z } of this.room.spotsOn(storey, table, found)) {
      copy.location = { name: 'table', x, y };
      copy.posZ = z ?? 0;
      placed.add(copy);
      copyPartsAlong(of, copy);
    }
    for (const copy of copies) if (!placed.has(copy)) copy.destroy();
    context.made.push(...placed);
  }

  /** The storey copies are set down on: that of the switch, or of the presser's piece where they gather round that. */
  private storeyToGatherOn(place: SwitchSpawnPlace, { character, host }: SwitchPressContext): number {
    return place === 'presser' && character?.location.name === 'table' ? this.room.storeyOf(character) : host.storey;
  }

  /** The cell copies gather round: the middle of what the switch sits on, or the presser's piece. */
  private gatherStart(grid: CellGrid, place: SwitchSpawnPlace, context: SwitchPressContext): number {
    const piece = context.character;
    if (place === 'presser' && piece && piece.location.name === 'table') {
      const cell = pieceCellOf(grid, piece, grid.sizePx);
      if (cell >= 0) return cell;
    }
    return middleCellOf(grid, context.host.cells);
  }

  /**
   * Sets out copies of something put out of sight, as many as the switch says, the thing itself left
   * out of sight (see {@link copyOut}). A seat holding no more than the shell of it (`holdsOnlyShell`),
   * as a player's on a room server does, brings it back to be handed the whole of it, puts it away
   * again and copies what it was handed; where the whole of it has not come in time, it puts it away
   * again all the same, sets out nothing and tells the master alone, by the switch's name.
   */
  private async revealCopies(action: SwitchReveal, context: SwitchPressContext): Promise<void> {
    const found = this.concealment.find(action.target, this.concealment.concealed());
    if (!found) return;
    if (!holdsOnlyShell(found)) {
      this.copyOut(found, action, context);
      return;
    }
    if (!this.concealment.revealByHand(found)) return;
    const whole = await this.wholeOf(found);
    this.history.quietly(() => {
      this.concealment.conceal(found);
      if (whole) this.copyOut(found, action, context);
    });
    if (whole) return;
    this.keepBack(this.t('feature.boardSwitch.copyLate', { name: this.hostName(context) }), 'master', context);
  }

  /**
   * Sets out copies of something put out of sight (`ConcealmentService.copyOut`), each where the
   * switch says. Where it stood, a piece's copies stand on the nearest cells round its own that
   * nothing stands on, and anything else's lie just where it lay, one on another. Round the switch
   * or the presser's piece, pieces gather as copies set down by a switch do (see {@link spawn}) and
   * anything else is set on a cell apiece, nearest first, keeping where it lies on its cell. A copy
   * that finds no room is not made. The pieces set out are kept with the press, as those set down are.
   */
  private copyOut(thing: TabletopObject, action: SwitchReveal, context: SwitchPressContext): void {
    const grid = this.presses.grid();
    const count = clampSwitchSpawn(action.count);
    if (thing instanceof GameCharacter) {
      if (grid) this.copyPieceOut(thing, grid, count, action, context);
      return;
    }
    if (action.place === 'origin') {
      for (let made = 0; made < count; made++) if (!this.concealment.copyOut(thing)) return;
      return;
    }
    if (!grid) return;
    const from = middleCellOf(grid, switchHostCells(thing, grid));
    for (const cell of copyCellsAround(grid, this.gatherStart(grid, action.place, context), count)) {
      const copy = this.concealment.copyOut(thing);
      if (!copy) return;
      shiftThing(copy, shiftBetweenCells(grid, from, cell));
    }
  }

  private copyPieceOut(
    piece: GameCharacter,
    grid: CellGrid,
    count: number,
    action: SwitchReveal,
    context: SwitchPressContext
  ): void {
    const table = this.tableSelecter.viewTable;
    if (!table) return;
    const characters = this.objectStore.getObjects<GameCharacter>(GameCharacter);
    const start =
      action.place === 'origin' ? pieceCellOf(grid, piece, grid.sizePx) : this.gatherStart(grid, action.place, context);
    if (start < 0) return;
    const copies: GameCharacter[] = [];
    for (let made = 0; made < count; made++) {
      const copy = this.concealment.copyOut(piece);
      if (copy instanceof GameCharacter) copies.push(copy);
    }
    const storey = action.place === 'origin' ? this.room.storeyOf(piece) : this.storeyToGatherOn(action.place, context);
    this.setOutCopies(piece, copies, { grid, table, start, storey }, characters, context);
  }

  /**
   * Waits for the whole of something this seat held only the shell of to come in once it has been
   * brought back, answering whether it came within {@link WHOLE_WAIT_MS}. It waits a turn past it,
   * by when what is held under it has come too, as a room server hands over all a write brings
   * about together.
   */
  private wholeOf(thing: TabletopObject): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const settle = (whole: boolean): void => {
        if (settled) return;
        settled = true;
        off();
        clearTimeout(late);
        resolve(whole);
      };
      const off = this.objectChange.onObjectChangedForIdentifier(thing.identifier, () => {
        if (!holdsOnlyShell(thing)) setTimeout(() => settle(true));
      });
      const late = setTimeout(() => settle(false), WHOLE_WAIT_MS);
    });
  }

  /**
   * Writes a line the room sees only as kept back.
   *
   * Sent from the presser, it is the presser's to read and the master's; sent from nobody in
   * particular, it is the master's alone, which is how painted ground keeps its quiet lines.
   */
  private keepBack(text: string, to: 'presser' | 'master', context: SwitchPressContext): void {
    const line = text.trim();
    if (line.length < 1 || !context.tab) return;
    const filled = context.character ? evaluateCharacterReferences(line, context.character).text : line;
    const from = to === 'presser' ? context.who.userId : undefined;
    this.chat.sendSecretSystemMessageToTab(context.tab, filled, from);
  }

  private hostName(context: SwitchPressContext): string {
    return context.host.name.trim() || context.definition.label.trim();
  }

  /** The name the presser goes by in the chat: their piece's, as the room is shown it, else their own. */
  private presserName(context: SwitchPressContext): string {
    return context.character ? saidNameOf(context.character) : context.who.name;
  }
}

/** How long a seat holding only the shell of something waits for the whole of it to come in. */
const WHOLE_WAIT_MS = 5000;

/** The switches that led to what a switch says, and who set it off, as the line is announced with. */
function trailOf({ chain, character, who }: SwitchPressContext): SaidTrail {
  return { chain, presser: character?.identifier ?? '', seat: who.userId };
}

/** What a countdown a switch holds goes by on this seat: the switch, and where in it the countdown stands. */
function leadKeyOf(switchIdentifier: string, path: string): string {
  return `${switchIdentifier} ${path}`;
}

/** Whether what a switch does puts music on or stops it, which a table it shows then leaves to it. */
function setsMusic(doing: readonly SwitchAction[]): boolean {
  return everySwitchAction(doing).some((action) => {
    if (action.kind === 'tableSetting') {
      return action.bgmStop || action.bgm.identifier.length > 0 || action.bgm.name.trim().length > 0;
    }
    if (action.kind !== 'scene' || action.keepBgm) return false;
    const scene = findByReference(BoardScene.all(), action.scene.identifier, action.scene.name)?.thing;
    return scene ? sceneBgmOf(scene) !== null : false;
  });
}
