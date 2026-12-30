import {
  diceTableMessage$,
  DiceTableMessageEvent,
  emitDiceBotCatalogLoaded,
  emitDiceBotUnreachable,
  emitDiceRolled,
  emitSendMessage,
  emitServerRollUnanswered,
  resourceEditMessage$,
  ResourceEditMessageEvent,
  sendMessage$,
  SendMessageEvent,
} from '@axe/core/event/domain-events';
import { Logger } from '@axe/core/logging/logger';
import { isNetworkIsolated, onNetworkIsolationEnded } from '@axe/core/network/network-isolation';
import { networkMessage$, networkSend } from '@axe/core/network/network-messaging';
import { getAuthorityPeerId, getMyPeerId, getRoomKey, isAuthorityOpen } from '@axe/core/network/peer-context-source';
import { AuthorityEvent, MAX_ROLL_ALIKE, MAX_ROLL_COMMAND_LENGTH } from '@axe/core/network/server/server-protocol';
import { SyncObject } from '@axe/core/sync/decorator';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { objectAdded$ } from '@axe/core/sync/object-store-events';
import { PromiseQueue } from '@axe/core/util/promise-queue';
import { toHalfWidth } from '@axe/core/util/string-util';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { answerColorsOf } from '@axe/domain/chat/chat-color';
import { ChatMessage, ChatMessageContext, ChatMessageTargetContext } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { writeRecipients } from '@axe/domain/chat/whisper-recipients';
import { hasSecretEditMark, resourceCommandSites } from '@axe/domain/data/resource-command-words';
import { DiceRollResult, ResourceEditProcessor } from '@axe/domain/data/resource-edit-processor';
import { diceRollDetailOf, encodeDiceRollDetail } from '@axe/domain/dice/dice-roll-detail';
import {
  isSecretRollLine,
  looksLikeDiceCommand,
  readRollLine,
  rollableText,
  rollsLine,
  secretRollMatch,
} from '@axe/domain/dice/dice-roll-line';
import { DiceTable } from '@axe/domain/dice/dice-table';
import { rollTargetSuffix, rollTogetherSuffix } from '@axe/domain/dice/roll-target-suffix';
import { ServerRollRequests } from '@axe/domain/dice/server-roll-requests';
import { type FaceSource, SharedFaces } from '@axe/domain/dice/shared-faces';
import { splitManyDice } from '@axe/domain/dice/split-dice';
import { GameSystemInfo } from 'bcdice/lib/bcdice/game_system_list.json';
import GameSystemClass from 'bcdice/lib/game_system';
import type Loader from 'bcdice/lib/loader/loader';
import type Result from 'bcdice/lib/result';

/** The dice bot everything starts with, which nobody has to have chosen. */
export const PLAIN_DICE_BOT = 'DiceBot';

/** How long the code of a game system may take to arrive before a call gives up on it for now. */
const FETCH_TIMEOUT_MS = 10_000;

/**
 * The answer to a roll as a line: said by the dice bot, after the line it answers, to whoever that
 * line was said to and to its speaker, in that line's colours and dice.
 */
function resultMessageContextOf(
  originalMessage: ChatMessage,
  text: string,
  isSecret: boolean,
  dicebot: string,
  rolledAt = ''
): ChatMessageContext {
  const context: ChatMessageContext = {
    identifier: '',
    tabIdentifier: originalMessage.tabIdentifier,
    originFrom: originalMessage.from,
    from: 'System-BCDice',
    timestamp: originalMessage.timestamp + 1,
    imageIdentifier: '',
    tag: isSecret ? 'system secret' : 'system',
    dicebot,
    name: isSecret ? `<Secret-BCDice：${originalMessage.name}>` : `<BCDice：${originalMessage.name}>`,
    text,
    ...answerColorsOf(originalMessage),
    diceLook: originalMessage.diceLook,
    diceImageIdentifier: originalMessage.diceImageIdentifier,
  };

  if (originalMessage.isDirect) context.to = writeRecipients([...originalMessage.sendTo, originalMessage.from]);
  if (rolledAt.length > 0) context.rolledAt = rolledAt;
  return context;
}

@SyncObject('dice-bot')
export class DiceBot extends GameObject {
  private static loader: Loader;
  private static queue: PromiseQueue | null = null;
  private static readonly unreachableSystems = new WeakSet<GameSystemClass>();
  /** Chat lines waiting for their game system, behind which the lines after them wait. */
  private static linesWaiting = 0;
  private resourceProcessor = new ResourceEditProcessor(
    DiceBot.diceRollAsync.bind(DiceBot),
    DiceBot.loadResourceGameSystemAsync.bind(DiceBot),
    DiceBot.isUnreachable.bind(DiceBot)
  );
  private cleanups: (() => void)[] = [];
  /**
   * The line last answered and how many answers it has been given, one per target in turn, whether
   * rolled here or asked of the room server: the answers share the line's time, and their fractions
   * keep them in the targets' order (see {@link answerOrder}).
   */
  private answersAsked = { source: '', count: 0 };
  /** The key of the room it last asked the room server for a roll in. */
  private rollsAskedIn: string | null = null;
  /** The rolls this seat asked of the room server and has no answer to yet. */
  private readonly serverRolls = new ServerRollRequests({
    send: (request) => {
      const authority = getAuthorityPeerId();
      if (authority) networkSend(AuthorityEvent.ROLL_REQUEST, request, authority);
    },
    answered: (answerIdentifier, sourceIdentifier) => {
      emitSendMessage({ messageIdentifier: answerIdentifier, messageTarget: null });
      emitDiceRolled({ sourceMessageIdentifier: sourceIdentifier, resultMessageIdentifier: answerIdentifier });
    },
    unanswered: (sourceIdentifier, reason) => {
      // Out of the room by then, the line is in no room to answer it.
      if (getAuthorityPeerId()) emitServerRollUnanswered({ messageIdentifier: sourceIdentifier, reason });
    },
    inRoom: () => getAuthorityPeerId() !== null && isAuthorityOpen() && !isNetworkIsolated(),
  });

  static diceBotInfos: GameSystemInfo[] = [];

  /**
   * The catalog entry for a game system made here rather than shipped with the dice library, listed
   * under the given locale.
   */
  static getCustomGameSystemInfo(ststem: GameSystemClass, locale: string): GameSystemInfo {
    const gameSystemInfo: GameSystemInfo = {
      id: ststem.ID,
      name: ststem.NAME,
      className: ststem.ID,
      sortKey: ststem.SORT_KEY,
      locale: locale,
      superClassName: 'Base',
    };
    return gameSystemInfo;
  }

  private static listAvailableGameSystems(): GameSystemInfo[] {
    const diceBotInfos: GameSystemInfo[] = DiceBot.loader.listAvailableGameSystems();
    return diceBotInfos;
  }

  /**
   * Rolls a command under a game system and returns the formatted result, whether it is secret, and
   * what the dice showed. Given `faces`, the dice take their faces from it: those thrown for the rolls
   * made with the same faces before it (see {@link SharedFaces}). More dice than the library throws at
   * once are thrown in parts (see {@link splitManyDice}).
   *
   * Rolls wait in the loading queue, so none runs before the library is ready. A command the system
   * does not recognise, or one that throws, gives an empty result.
   */
  static async diceRollAsync(
    message: string,
    gameSystem: GameSystemClass,
    faces?: FaceSource
  ): Promise<DiceRollResult> {
    return DiceBot.loadingQueue.add(() => {
      try {
        const command = splitManyDice(message, gameSystem);
        const result = faces ? rollWithFaces(command, gameSystem, faces) : gameSystem.eval(command);
        if (result) {
          Logger.info(`[DiceRoll] ${gameSystem.ID}: ${result.text}${result.secret ? ' (secret)' : ''}`);
          return {
            id: gameSystem.ID,
            result: `${gameSystem.ID} : ${result.text}`
              .replace(/\n*(#\d+)\n/gi, '\n$1 ') // shows each repeated roll on a line of its own
              .replace(/: \n/, ': '), // drops the extra line break right after the header
            isSecret: result.secret,
            // This is the only place they can be had; once the text is formatted they cannot be read back.
            detail: diceRollDetailOf(gameSystem.ID, result),
          };
        }
      } catch (e) {
        Logger.error('[DiceBot] ダイスロール失敗', e);
      }
      return { id: gameSystem.ID, result: '', isSecret: false, detail: null };
    });
  }

  /**
   * The help text of a game system, loading the system if it has not been. Empty when it cannot be
   * loaded.
   *
   * Calling it and ignoring the answer is how a system is loaded ahead of its first roll.
   */
  static async getHelpMessage(gameType: string): Promise<string> {
    try {
      const gameSystem = await DiceBot.loadGameSystemAsync(gameType);
      return gameSystem.HELP_MESSAGE;
    } catch (e) {
      Logger.error('[DiceBot] ヘルプメッセージ取得失敗', e);
    }
    return '';
  }

  /**
   * A hook for game systems made here rather than in the dice library. There are none, so it always
   * answers null.
   */
  static loadCustomGameSystem(_gameType: string): GameSystemClass | null {
    return null;
  }

  /**
   * The game system for an id, fetching its code the first time.
   *
   * An id not in the catalog gives the plain dice bot. One whose code cannot be fetched, or does not
   * arrive within ten seconds, gives a stand-in under the same id that recognises no command and
   * rolls nothing; the next call tries the fetch again.
   */
  static async loadGameSystemAsync(gameType: string): Promise<GameSystemClass> {
    return await DiceBot.loadingQueue.add(() => {
      const system = this.loadCustomGameSystem(gameType);
      if (system) {
        return system;
      }
      return DiceBot.loadedOrFetched(DiceBot.catalogIdOf(gameType));
    });
  }

  /**
   * The game system a chat line is sent under, which the line is tagged with.
   *
   * A system already loaded is handed over at once. So is a line no system could take for a secret
   * roll, under a description holding only the id: such a line is tagged with the id alone whichever
   * system it is sent under, so it need not wait for the code to arrive. Any other line waits for the
   * system, as does every line after one that waits, so lines go out in the order they were written.
   * Every line waits until the catalog of systems has loaded.
   */
  static async gameSystemForLineAsync(gameType: string, text: string): Promise<GameSystemClass> {
    if (DiceBot.linesWaiting === 0 && DiceBot.diceBotInfos.length > 0) {
      const custom = this.loadCustomGameSystem(gameType);
      if (custom) return custom;
      const id = DiceBot.catalogIdOf(gameType);
      const loaded = DiceBot.loadedSystem(id);
      if (loaded) return loaded;
      if (!DiceBot.mayBeSecretRoll(text)) return DiceBot.describedSystem(id);
    }
    DiceBot.linesWaiting++;
    try {
      return await DiceBot.loadGameSystemAsync(gameType);
    } finally {
      DiceBot.linesWaiting--;
    }
  }

  /**
   * The game system for an id when its code is already here, without waiting or fetching: null
   * while the catalog or the system has yet to load. An id not in the catalog answers the plain dice
   * bot, as a roll would be made with.
   */
  static loadedGameSystem(gameType: string): GameSystemClass | null {
    if (DiceBot.diceBotInfos.length < 1) return null;
    return this.loadCustomGameSystem(gameType) ?? DiceBot.loadedSystem(DiceBot.catalogIdOf(gameType));
  }

  private static catalogIdOf(gameType: string): string {
    return DiceBot.diceBotInfos.some((info) => info.id === gameType) ? gameType : PLAIN_DICE_BOT;
  }

  private static loadedSystem(id: string): GameSystemClass | null {
    try {
      return DiceBot.loader.getGameSystemClass(id);
    } catch {
      return null;
    }
  }

  /**
   * Whether some game system could take the line for a secret roll, or a reference filled in
   * before the line is tagged could make it one.
   *
   * A line is a secret roll only when, after any repeat count, it begins with `s` and the system
   * recognises what follows. Every system's command pattern can begin with any character, so
   * anything after the `s` counts. A reference in braces is filled in from the speaker's data before
   * the chat window tags the line, and could bring an `s` of its own.
   */
  private static mayBeSecretRoll(text: string): boolean {
    return secretRollMatch(text) !== null || toHalfWidth(text).includes('{');
  }

  /**
   * The game system a resource change is worked out with: the message's own, or the plain dice bot
   * while the code of that one cannot be fetched.
   *
   * A change's amount is arithmetic and plain dice, which the plain dice bot can work out, so a
   * change is not held up by a system it rarely needs. A bracketed command only the room's system
   * knows is then reported as one that could not be worked out, and a division may round as the
   * plain dice bot does rather than as that system would.
   */
  private static async loadResourceGameSystemAsync(gameType: string): Promise<GameSystemClass> {
    const gameSystem = await DiceBot.loadGameSystemAsync(gameType);
    if (!DiceBot.isUnreachable(gameSystem)) return gameSystem;
    return DiceBot.loadGameSystemAsync(PLAIN_DICE_BOT);
  }

  /**
   * The system under an id, fetching its chunk when it has not been loaded.
   *
   * A chunk that cannot be fetched - the line dropped, or a tab left open across a release asks
   * for one that is gone - gives the stand-in rather than another system, so a line sent under it
   * keeps the id the room chose and is never rolled by rules it was not meant for. Nothing about
   * the failure is kept here. Whether the next fetch can succeed is up to the browser, some of
   * which hold on to a failed module until the page is reloaded.
   */
  private static async loadedOrFetched(id: string): Promise<GameSystemClass> {
    try {
      return DiceBot.loader.getGameSystemClass(id);
    } catch {
      try {
        return await DiceBot.withinFetchTimeout(DiceBot.loader.dynamicLoad(id));
      } catch (e) {
        Logger.warn(`[DiceBot] ${id} を読み込めません`, e);
        return DiceBot.unreachableSystem(id);
      }
    }
  }

  /**
   * The fetch, or a rejection once it has taken longer than FETCH_TIMEOUT_MS, so a fetch that
   * stalls on a poor connection holds up the queue behind it for no longer than that. The fetch
   * itself carries on, and a system that arrives late is there for the next call.
   */
  private static withinFetchTimeout<T>(fetching: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`No answer within ${FETCH_TIMEOUT_MS} ms`)), FETCH_TIMEOUT_MS);
    });
    return Promise.race([fetching, timedOut]).finally(() => clearTimeout(timer));
  }

  /**
   * A stand-in for a system whose code could not be fetched, which the dice bot knows by sight and
   * rolls nothing under.
   */
  private static unreachableSystem(id: string): GameSystemClass {
    const system = DiceBot.describedSystem(id);
    DiceBot.unreachableSystems.add(system);
    return system;
  }

  /**
   * A system known only from the catalog: its id and name, no help, no command pattern, and an eval
   * that recognises nothing. It is never constructed, so it has no constructor.
   */
  private static describedSystem(id: string): GameSystemClass {
    const info = DiceBot.diceBotInfos.find((each) => each.id === id);
    return {
      ID: id,
      NAME: info?.name ?? id,
      SORT_KEY: info?.sortKey ?? '',
      HELP_MESSAGE: '',
      COMMAND_PATTERN: null,
      eval: () => null,
    } as unknown as GameSystemClass;
  }

  /**
   * Whether the system is the stand-in for one whose code could not be fetched, which recognises no
   * command and rolls nothing.
   */
  static isUnreachable(gameSystem: GameSystemClass): boolean {
    return DiceBot.unreachableSystems.has(gameSystem);
  }

  /**
   * Whether a line said under the system is one the dice bot answers with a roll: the system's code
   * is here, and the line holds a command it rolls.
   */
  static rollsUnder(gameSystem: GameSystemClass, text: string): boolean {
    return (
      !DiceBot.isUnreachable(gameSystem) && rollsLine(readRollLine(rollableText(text)), gameSystem.COMMAND_PATTERN)
    );
  }

  private static get loadingQueue(): PromiseQueue {
    if (!DiceBot.queue) DiceBot.queue = DiceBot.initializeDiceBotQueue();
    return DiceBot.queue;
  }

  /**
   * Resolves once the dice library and its catalog of game systems have loaded, starting the load
   * when nothing has asked for it yet.
   */
  static ensureLoaded(): Promise<void> {
    return DiceBot.loadingQueue.add(() => undefined);
  }

  private static initializeDiceBotQueue(): PromiseQueue {
    const queue = new PromiseQueue('DiceBotQueue');
    queue.add(async () => {
      const { default: BCDiceLoader } = await import('@axe/domain/dice/bcdice/bcdice-loader');
      DiceBot.loader = new BCDiceLoader();
      DiceBot.diceBotInfos = DiceBot.listAvailableGameSystems().sort((a, b) => {
        if (a.sortKey < b.sortKey) return -1;
        if (a.sortKey > b.sortKey) return 1;
        return 0;
      });
      emitDiceBotCatalogLoaded();
    });
    return queue;
  }

  /** Every dice table in the room. */
  getDiceTables(): DiceTable[] {
    return ObjectStore.instance.getObjects(DiceTable);
  }

  /**
   * Strips the resource and buff commands aimed at the speaker out of a chat line, keeping the ones
   * aimed at a target.
   *
   * A line sent to several targets is repeated for each, and only the first copy should change the
   * speaker's own sheet. What is taken out is what the line is read to carry out, so the copy holds
   * the same aimed commands: each `:` or `&` command that does not follow a `t`, with the `s` that
   * makes it secret, and each `&&` sweep. Everything else is kept as it was written, a stamp put
   * inside the line among it.
   */
  static deleteMyselfResourceBuff(str: string): string {
    const words = resourceCommandSites(str);
    const own = [...words.resources, ...words.buffs]
      .filter((site) => !site.command.startsWith('t'))
      .concat(words.sweeps)
      .sort((a, b) => b.from - a.from);
    let kept = str;
    for (const site of own) kept = kept.slice(0, site.markFrom) + kept.slice(site.to);
    return kept;
  }

  /**
   * Whether the line holds a secret resource or buff command, an `s:`, `st:`, `s&` or `st&` at the
   * start or after a space.
   */
  checkSecretEditCommand(chatText: string): boolean {
    return hasSecretEditMark(chatText);
  }

  /**
   * Whether the line is a secret roll under the game system: an `s` in front of a command the
   * system recognises, after any repeat count.
   *
   * The stand-in for a system whose code could not be fetched has no pattern to recognise a
   * command by, so there an `s` counts when the first word after it holds a digit or one of
   * `<>=[(`, which keeps a secret roll's command out of the open line. Any other system with no
   * command pattern has no secret lines.
   */
  checkSecretDiceCommand(gameSystem: GameSystemClass, chatText: string): boolean {
    return isSecretRollLine(gameSystem, DiceBot.isUnreachable(gameSystem), chatText);
  }

  /**
   * Starts answering the local user's own chat lines once the dice bot is in the store: rolls, dice
   * table commands and resource commands.
   */
  override onStoreAdded() {
    super.onStoreAdded();
    this.cleanups.push(sendMessage$.subscribe((data) => this.handleSendMessage(data)));
    this.cleanups.push(diceTableMessage$.subscribe((data) => this.handleDiceTableMessage(data)));
    this.cleanups.push(resourceEditMessage$.subscribe((data) => this.handleResourceEditMessage(data)));
    this.cleanups.push(objectAdded$.subscribe((event) => this.serverRolls.arrived(event.identifier)));
    this.cleanups.push(networkMessage$.subscribe((message) => this.followServerRolls(message)));
    // Cut off from the room, as while a replay's board is shown, what is asked of the server goes
    // nowhere; back in it, the rolls still unanswered are asked for again.
    this.cleanups.push(
      onNetworkIsolationEnded(() => {
        if (getAuthorityPeerId() !== null && isAuthorityOpen()) this.serverRolls.askAgain();
      })
    );
  }

  /**
   * Follows what becomes of the rolls asked of the room server: one it would not make, the seat
   * getting back into the room, where it asks again for what is unanswered, and another room
   * entered, where nothing asked before is answered any more. Joining the same room again, as a
   * reconnect does, a login or logout in the room, or coming back from the lobby after giving up on
   * the link, is getting back in; out of any room, the rolls wait for it.
   */
  private followServerRolls(message: { eventName: string; data: unknown }): void {
    switch (message.eventName) {
      case AuthorityEvent.ROLL_REJECTED: {
        const data = message.data as { identifier?: unknown; reason?: unknown } | null;
        if (typeof data?.identifier !== 'string') return;
        this.serverRolls.rejected(data.identifier, typeof data.reason === 'string' ? data.reason : 'failed');
        return;
      }
      case 'PEER_RECONNECT': {
        const data = message.data as { peerId?: unknown; state?: unknown } | null;
        if (data?.peerId !== getMyPeerId()) return;
        if (data.state === 'retrying') this.serverRolls.pause();
        if (data.state === 'recovered' || data.state === 'resumed') this.serverRolls.askAgain();
        return;
      }
      case 'OPEN_NETWORK': {
        const roomKey = getRoomKey();
        if (roomKey === null) this.serverRolls.pause();
        else if (roomKey === this.rollsAskedIn) this.serverRolls.askAgain();
        else this.serverRolls.clear();
        return;
      }
    }
  }

  private async handleSendMessage(data: SendMessageEvent) {
    const chatMessage = ObjectStore.instance.get<ChatMessage>(data.messageIdentifier);
    if (!chatMessage || !chatMessage.isSendFromSelf || chatMessage.isSystem) {
      return;
    }

    let text: string;
    if (data.messageTarget) {
      text = rollableText(data.messageTarget.text);
    } else {
      text = rollableText(chatMessage.text);
    }

    const gameType: string = chatMessage.tags ? chatMessage.tags[0] : '';
    const alike = data.messageTarget?.alike ?? [];
    if (alike.length > 0) {
      await this.rollAlike(alike, chatMessage, gameType);
      return;
    }

    try {
      const line = readRollLine(text);
      const repeat = line.repeat;
      let rollText = line.rollText;
      const gameSystem = await DiceBot.loadGameSystemAsync(gameType);
      if (DiceBot.isUnreachable(gameSystem)) {
        if (looksLikeDiceCommand(rollText)) {
          emitDiceBotUnreachable({ messageIdentifier: chatMessage.identifier, gameType: gameSystem.ID });
        }
        return;
      }
      if (!rollsLine(line, gameSystem.COMMAND_PATTERN)) {
        return;
      }

      // A room server rolls the dice itself, so that nobody can change what they showed; a line too
      // long for it to take is rolled here, as without one, and so is a line said to a table cut off
      // from the room, as while a replay's board is shown, where the server's answer would never come.
      const aimedAt = rolledAtSuffixOf(data.messageTarget);
      const rolledAt = rolledAtOf(data.messageTarget);
      const asked = splitManyDice(text, gameSystem);
      if (getAuthorityPeerId() && !isNetworkIsolated() && asked.length <= MAX_ROLL_COMMAND_LENGTH) {
        this.askServerToRoll(asked, gameSystem.ID, chatMessage, aimedAt, rolledAt);
        return;
      }

      if (repeat > 1) {
        rollText = `x${repeat} ${rollText}`;
      }

      const rollResult = await DiceBot.diceRollAsync(rollText, gameSystem);
      if (!rollResult.result) {
        return;
      }

      this.sendResultMessage(rollResult, chatMessage, aimedAt, rolledAt);
    } catch (e) {
      Logger.error('[DiceBot] ダイスコマンド処理エラー', e);
    }
  }

  /**
   * Rolls a line aimed at several pieces at once for each of them, as each one's own numbers fill it
   * in, with the dice thrown once for them all, and answers each on a line of its own named after
   * the piece and kept as rolled at it. A piece whose line rolls nothing is left unanswered.
   *
   * A room server rolls them all in one request, as it rolls a line by itself; lines too long or
   * too many for it to take are rolled here, as without one.
   */
  private async rollAlike(alike: AlikeTargets, chatMessage: ChatMessage, gameType: string): Promise<void> {
    try {
      const gameSystem = await DiceBot.loadGameSystemAsync(gameType);
      if (DiceBot.isUnreachable(gameSystem)) return;
      const lines = alike.flatMap((target): AlikeLine[] => {
        const text = rollableText(target.text);
        const line = readRollLine(text);
        if (!rollsLine(line, gameSystem.COMMAND_PATTERN)) return [];
        const rollText = line.repeat > 1 ? `x${line.repeat} ${line.rollText}` : line.rollText;
        const suffix = rollTargetSuffix(saidNameOf(target.object));
        return [{ text: splitManyDice(text, gameSystem), rollText, suffix, at: target.object.identifier ?? '' }];
      });
      if (lines.length < 1) return;
      if (
        getAuthorityPeerId() &&
        !isNetworkIsolated() &&
        lines.length - 1 <= MAX_ROLL_ALIKE &&
        lines.every((line) => line.text.length <= MAX_ROLL_COMMAND_LENGTH)
      ) {
        this.askServerToRollAlike(lines, gameSystem.ID, chatMessage);
        return;
      }
      const faces = new SharedFaces();
      for (const line of lines) {
        const rollResult = await DiceBot.diceRollAsync(line.rollText, gameSystem, faces);
        if (!rollResult.result) continue;
        this.sendResultMessage(rollResult, chatMessage, line.suffix, line.at);
      }
    } catch (e) {
      Logger.error('[DiceBot] ダイスコマンド処理エラー', e);
    }
  }

  private async handleDiceTableMessage(data: DiceTableMessageEvent) {
    const chatMessage = ObjectStore.instance.get<ChatMessage>(data.messageIdentifier);
    if (!chatMessage || !chatMessage.isSendFromSelf || chatMessage.isSystem) {
      return;
    }

    const text: string = rollableText(chatMessage.text).trim();
    const splitText = text.split(/\s/);

    const diceTable = this.getDiceTables();
    if (!diceTable || splitText.length === 0) {
      return;
    }

    let rollTable: DiceTable | null = null;
    for (const table of diceTable) {
      if (table.command === splitText[0]) {
        rollTable = table;
      }
    }
    if (!rollTable) {
      return;
    }

    try {
      const regArray = /^((\d+)?\s+)?(.*)?/gi.exec(rollTable.dice);
      const repeat: number = regArray![2] != null ? Number(regArray![2]) : 1;
      const rollText: string = regArray![3] != null ? regArray![3] : text;
      const finalResult: DiceRollResult = { id: null, result: '', isSecret: false };
      for (let i = 0; i < repeat && i < 32; i++) {
        const gameSystem = await DiceBot.loadGameSystemAsync(rollTable.diceTablePalette!.dicebot);
        if (DiceBot.isUnreachable(gameSystem)) {
          emitDiceBotUnreachable({ messageIdentifier: chatMessage.identifier, gameType: gameSystem.ID });
          return;
        }
        const rollResult = await DiceBot.diceRollAsync(rollText, gameSystem);
        if (rollResult.result.length < 1) {
          break;
        }

        finalResult.result += rollResult.result;
        finalResult.isSecret = finalResult.isSecret || rollResult.isSecret;
        if (1 < repeat) {
          finalResult.result += ` #${i + 1}`;
        }
      }

      const rolledDiceNum = finalResult.result.match(/\d+$/);
      let tableAns = 'ダイス目の番号が表にありません';
      if (rolledDiceNum) {
        const tablePalette = rollTable.diceTablePalette!.getPalette();
        for (const entry of tablePalette) {
          const splitOneTable = entry.split(/[:：,，\s]/);
          if (splitOneTable[0] === rolledDiceNum[0]) {
            tableAns = entry.replace(/\\n/g, '\n');
          }
        }
      }
      finalResult.result += `\n${tableAns}`;
      this.sendResultMessage(finalResult, chatMessage);
    } catch (e) {
      Logger.error('[DiceBot] ダイス表処理エラー', e);
    }
  }

  private async handleResourceEditMessage(data: ResourceEditMessageEvent) {
    const chatMessage = ObjectStore.instance.get<ChatMessage>(data.messageIdentifier);
    if (!chatMessage || !chatMessage.isSendFromSelf || chatMessage.isSystem) {
      return;
    }

    void this.resourceProcessor.checkResourceEditCommand(
      chatMessage,
      (data.messageTargetContext as ChatMessageTargetContext[] | null) ?? []
    );
  }

  private sendResultMessage(
    rollResult: DiceRollResult,
    originalMessage: ChatMessage,
    multiTargetOption?: string,
    rolledAt = ''
  ) {
    let result: string = rollResult.result;
    if (result.length < 1) {
      return;
    }
    result = result.replace(/[＞]/g, (_s) => '→').trim();

    if ((result.match(/ → /g) ?? []).length >= 3) {
      result = result.replace(/ → /g, '\n→ ');
    }

    const diceBotMessage = resultMessageContextOf(
      originalMessage,
      multiTargetOption ? `${result}${multiTargetOption}` : result,
      rollResult.isSecret,
      encodeDiceRollDetail(rollResult.detail ?? null),
      rolledAt
    );
    const chatTab = ObjectStore.instance.get<ChatTab>(originalMessage.tabIdentifier);
    if (chatTab) {
      const chat = chatTab.addMessage(diceBotMessage);
      chat.placeWithinMoment(this.answerOrder(originalMessage));
      emitSendMessage({ messageIdentifier: chat.identifier, messageTarget: null });
      // What the dice showed lives on the answer and the notation on the line it answered,
      // so anything that ties the two together needs both.
      emitDiceRolled({ sourceMessageIdentifier: originalMessage.identifier, resultMessageIdentifier: chat.identifier });
    }
  }

  /**
   * The fraction of the line's time the next answer to a line is put at, counting the answers it has
   * been given: the first at none, each after it a little further on.
   */
  private answerOrder(originalMessage: ChatMessage): number {
    const asked = this.answersAsked;
    this.answersAsked = {
      source: originalMessage.identifier,
      count: asked.source === originalMessage.identifier ? asked.count + 1 : 0,
    };
    return Math.min(this.answersAsked.count / 1000, 0.999);
  }

  /**
   * Asks the room server to roll a line's dice. The answer is made ready here, as for a roll made
   * here, but left for the server to fill in and say; once it arrives, it is treated as a roll made
   * here, rolling its dice sound and its dice.
   */
  private askServerToRoll(
    command: string,
    gameSystem: string,
    originalMessage: ChatMessage,
    suffix?: string,
    rolledAt = ''
  ) {
    const chatTab = ObjectStore.instance.get<ChatTab>(originalMessage.tabIdentifier);
    if (!getAuthorityPeerId() || !(chatTab instanceof ChatTab)) return;

    const answer = this.answerToAsk(chatTab, originalMessage, rolledAt);
    const request: Record<string, unknown> = {
      message: answer.message,
      command,
      gameSystem,
      speaker: originalMessage.name,
    };
    if (suffix) request['suffix'] = suffix;
    this.rollsAskedIn = getRoomKey();
    this.serverRolls.ask(answer.identifier, originalMessage.identifier, request);
  }

  /**
   * Asks the room server to roll a line aimed at several pieces at once for each of them, in one
   * request: the first piece's line as the request's own, and the others' as lines rolled alike with
   * its dice. Each answer is made ready here, in the pieces' order, as for a line asked of it alone.
   */
  private askServerToRollAlike(lines: readonly AlikeLine[], gameSystem: string, originalMessage: ChatMessage) {
    const chatTab = ObjectStore.instance.get<ChatTab>(originalMessage.tabIdentifier);
    if (!getAuthorityPeerId() || !(chatTab instanceof ChatTab)) return;

    const answers = lines.map((line) => ({ line, answer: this.answerToAsk(chatTab, originalMessage, line.at) }));
    const [first, ...rest] = answers;
    const request: Record<string, unknown> = {
      message: first.answer.message,
      command: first.line.text,
      gameSystem,
      speaker: originalMessage.name,
    };
    if (first.line.suffix) request['suffix'] = first.line.suffix;
    if (rest.length > 0) {
      request['alike'] = rest.map(({ line, answer }) => ({
        message: answer.message,
        command: line.text,
        ...(line.suffix ? { suffix: line.suffix } : {}),
      }));
    }
    this.rollsAskedIn = getRoomKey();
    this.serverRolls.ask(
      first.answer.identifier,
      originalMessage.identifier,
      request,
      rest.map(({ answer }) => answer.identifier)
    );
  }

  /**
   * An answer to a line made ready for the room server to fill in and say: its identifier, and the
   * object it is sent as, put among the line's other answers in turn.
   */
  private answerToAsk(chatTab: ChatTab, originalMessage: ChatMessage, rolledAt: string) {
    const answer = chatTab.createMessage(resultMessageContextOf(originalMessage, '', false, '', rolledAt));
    const message = answer.contextAsLastChildOf(chatTab);
    message.syncData = { ...message.syncData, minorIndex: this.answerOrder(originalMessage) };
    return { identifier: answer.identifier, message };
  }

  /** Stops answering chat lines once the dice bot leaves the store. */
  override onStoreRemoved() {
    super.onStoreRemoved();
    this.cleanups.forEach((c) => c());
    this.cleanups = [];
    this.serverRolls.clear();
  }
}

/** The pieces a line aimed at them all at once is rolled for alike, each with the line as filled in for it. */
type AlikeTargets = NonNullable<NonNullable<SendMessageEvent['messageTarget']>['alike']>;

/** One piece's line of those rolled alike, as it is rolled: as the server takes it, as rolled here, and whom it is at. */
interface AlikeLine {
  /** The line in half-width, as a room server takes it, with more dice than are thrown at once in parts. */
  text: string;
  /** The command rolled here, with its repeat count put as the dice library reads it. */
  rollText: string;
  /** The piece's name after the answer, as ` [name]`. */
  suffix: string | undefined;
  /** The piece's identifier, kept on the answer as whom it was rolled at. */
  at: string;
}

/**
 * Rolls a command under a game system with the dice showing the faces `faces` gives them: the roll's
 * own thrower stands for each die thrown afresh.
 */
function rollWithFaces(command: string, gameSystem: GameSystemClass, faces: FaceSource): Result | null {
  const roll = new gameSystem(command);
  const randomizer = roll.randomizer;
  const fresh = randomizer.$random.bind(randomizer);
  randomizer.$random = faces.forRoll(fresh);
  return roll.eval();
}

/** The piece a roll is made at alone, by its identifier; empty for one made at nobody or at everyone at once. */
function rolledAtOf(target: SendMessageEvent['messageTarget'] | undefined): string {
  if (target?.together && target.together.length > 0) return '';
  return target?.object?.identifier ?? '';
}

/**
 * Who a roll is made at, as written after its answer, with or without a room server: the target's
 * name as the room is told it (see `saidNameOf`), or as many of the names of everyone a line is aimed
 * at all at once as a server takes, each with no brackets that would end the list early; none for a
 * roll made at nobody.
 */
function rolledAtSuffixOf(target: SendMessageEvent['messageTarget'] | undefined): string | undefined {
  if (target?.together && target.together.length > 0) return rollTogetherSuffix(target.together);
  return target?.object ? rollTargetSuffix(saidNameOf(target.object)) : undefined;
}
