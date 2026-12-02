import { inject, Injectable } from '@angular/core';
import { ActiveChatTabService } from '@axe/application/chat/active-chat-tab.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { TurnChatCommandService } from '@axe/application/turn/turn-chat-command.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { buildMacroMessage } from '@axe/domain/chat/character-macro';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { OutgoingStamp } from '@axe/domain/chat/chat-outgoing';
import { evaluateCharacterReferences } from '@axe/domain/chat/chat-palette';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { DiceBot, PLAIN_DICE_BOT } from '@axe/domain/dice/dice-bot';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import GameSystemClass from 'bcdice/lib/game_system';

export interface MacroSendOptions {
  tab?: ChatTab | null;
  /** Already loaded by the caller. Left out, the game system is looked up from `gameType`. */
  gameSystem?: GameSystemClass | null;
  gameType?: string;
  sendFrom?: string;
  sendTo?: string;
  portraitIndex?: number;
  colorIndex?: number;
  color?: string;
  /** Null says to send none at all, which is how the remote controller's notices speak. */
  bubbles?: { light: string; dark: string } | null;
  replyTo?: string;
  quoteOf?: string;
  targets?: readonly GameCharacter[];
  /**
   * Whether the line is one a game master wrote for whoever sets it off to say, as a switch's line
   * is, which is marked as the master's words (see `ChatMessageService.asMastersWords`).
   */
  mastersWords?: boolean;
  /**
   * Whether the line is one the rules of play say for the piece from whichever seat carries them out,
   * as what a fall does is, which the room's limit on whom a player speaks as does not hold back (see
   * `ChatMessageService.asRulesWords`).
   */
  rulesWords?: boolean;
  /** A stamp to send under the line. */
  stamp?: OutgoingStamp;
  /** The number the reader picked to fill a `{目標値}` in the line with; absent to fill it with the one found. */
  targetNumber?: number;
}

/**
 * A system somebody actually chose, rather than the one everything starts with.
 *
 * A piece's palette and the room both carry `DiceBot` from the moment they are made, so
 * reading either as an answer would mean nothing chosen further along could ever be heard.
 */
function chosenSystem(gameType: string | undefined | null): string {
  return gameType && gameType !== PLAIN_DICE_BOT ? gameType : '';
}

@Injectable({ providedIn: 'root' })
export class CharacterMacroService {
  private readonly objectStore = inject(ObjectStore);
  private readonly chatMessageService = inject(ChatMessageService);
  private readonly activeChatTab = inject(ActiveChatTabService);
  private readonly turnCommands = inject(TurnChatCommandService);
  private readonly t = inject(TRANSLATE_FN);

  /** The pieces on the table someone has marked, which a line aimed at a target speaks to. */
  markedCharacters(): GameCharacter[] {
    return this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter((character) => character.location.name === 'table' && character.targeted);
  }

  /**
   * Speaks a palette line as a piece, with the game system already in hand or none at all.
   *
   * References to the piece's data in the line are filled in and the marked pieces stand in as the
   * targets unless others are given. Answers null, sending nothing, when there is no tab to speak
   * into, or where the reader may not say lines as whom it is said as (`ChatMessageService.maySendAs`).
   * A line that opens with a round command, `&T`, is said as the command, which moves the round, and
   * then as the rest (see `TurnChatCommandService.say`); the stamp and what the line answers and
   * quotes go with the last of them said.
   */
  send(character: GameCharacter, line: string, options: MacroSendOptions = {}): ChatMessage | null {
    const tab = this.resolveTab(options.tab);
    if (!tab) return null;
    return this.turnCommands.say(line, options.sendFrom ?? character.identifier, tab, (text, last) =>
      this.sayLine(
        character,
        text,
        tab,
        last ? options : { ...options, stamp: undefined, replyTo: undefined, quoteOf: undefined }
      )
    );
  }

  /** Says one line as a piece into a tab, as {@link send} tells. */
  private sayLine(character: GameCharacter, line: string, tab: ChatTab, options: MacroSendOptions): ChatMessage | null {
    const targets = options.targets ?? this.markedCharacters();
    const message = buildMacroMessage(character, line, targets, this.t('feature.chat.palette.noTarget'));
    const bubbles = this.resolveBubblesOption(character, options);

    return this.chatMessageService.sendMessage(
      tab,
      message.text,
      options.gameSystem ?? null,
      options.sendFrom ?? character.identifier,
      options.sendTo ?? '',
      options.portraitIndex ?? character.selectedPortraitIndex,
      options.color ?? this.resolveColor(character, options.colorIndex ?? 0),
      message.targetContexts,
      message.attachmentImageIdentifiers,
      options.replyTo,
      options.quoteOf,
      bubbles,
      undefined,
      options.stamp,
      options.targetNumber
    );
  }

  /**
   * Speaks a palette line as a piece, loading the dice system it is rolled under first.
   *
   * The system is the one asked for, else the piece's palette's, else the room's default, else
   * whatever chat is set to; the plain bot the piece and the room start with does not count as a
   * choice. A game system handed in skips the lookup. It is said as {@link send} says it, the master's
   * words and what the rules of play say going out as whichever piece they are said as.
   */
  async sendAsCharacter(
    character: GameCharacter,
    line: string,
    options: MacroSendOptions = {}
  ): Promise<ChatMessage | null> {
    if (options.gameSystem !== undefined) return this.markedAs(options, () => this.send(character, line, options));

    const gameType =
      options.gameType ||
      chosenSystem(character.chatPalette?.dicebot) ||
      chosenSystem(Config.instance.defaultDiceBot) ||
      this.chatMessageService.gameType;
    const gameSystem = await DiceBot.loadGameSystemAsync(gameType);
    return this.markedAs(options, () => this.send(character, line, { ...options, gameSystem }));
  }

  /**
   * Speaks a line as the reader themselves, with no piece speaking, as the chat does when nobody
   * is picked.
   *
   * Dice are rolled under the system asked for, else the room's default, else whatever chat is set
   * to. Answers null, sending nothing, when there is no tab to speak into or nobody to speak as. A
   * round command the line opens with is carried out as in {@link send}.
   */
  async sendAsSelf(
    line: string,
    options: Pick<MacroSendOptions, 'tab' | 'gameType' | 'mastersWords'> = {}
  ): Promise<ChatMessage | null> {
    const tab = this.resolveTab(options.tab);
    const cursor = PeerCursor.myCursor;
    if (!tab || !cursor) return null;
    const gameType =
      options.gameType || chosenSystem(Config.instance.defaultDiceBot) || this.chatMessageService.gameType;
    const gameSystem = await DiceBot.loadGameSystemAsync(gameType);
    return this.markedAs(options, () =>
      this.turnCommands.say(line, cursor.identifier, tab, (text) =>
        this.chatMessageService.sendMessage(tab, text, gameSystem, cursor.identifier, '', 0, cursor.chatColorCode[0])
      )
    );
  }

  /**
   * Speaks a line under a name of its own, the way something on the table talks.
   *
   * References in the line are filled in from the piece given, where there is one, so a door can
   * ask for the presser's own skill. Dice are rolled under the system asked for, else that piece's,
   * else the room's.
   */
  async sendAsNamed(
    name: string,
    line: string,
    character: GameCharacter | null,
    options: Pick<MacroSendOptions, 'tab' | 'gameType' | 'mastersWords'> = {}
  ): Promise<ChatMessage | null> {
    const tab = this.resolveTab(options.tab);
    if (!tab) return null;
    const gameType =
      options.gameType ||
      chosenSystem(character?.chatPalette?.dicebot) ||
      chosenSystem(Config.instance.defaultDiceBot) ||
      this.chatMessageService.gameType;
    const gameSystem = await DiceBot.loadGameSystemAsync(gameType);
    const text = character ? evaluateCharacterReferences(line, character).text : line;
    return this.markedAs(options, () => this.chatMessageService.sendAsNamed(tab, text, gameSystem, name));
  }

  /**
   * Sends at once through `send`, marked as a game master's words, and said as what the rules of play
   * say, where the options say the line is.
   */
  private markedAs<T>(options: Pick<MacroSendOptions, 'mastersWords' | 'rulesWords'>, send: () => T): T {
    const marked = options.mastersWords ? () => this.chatMessageService.asMastersWords(send) : send;
    return options.rulesWords ? this.chatMessageService.asRulesWords(marked) : marked();
  }

  /**
   * Says something already worked out, such as the note a buff leaves behind.
   *
   * A panel that has nobody picked still has things to announce, so the speaker may be absent.
   */
  announce(character: GameCharacter | null, text: string, options: MacroSendOptions = {}): ChatMessage | null {
    const tab = this.resolveTab(options.tab);
    if (!tab) return null;

    return this.chatMessageService.sendMessage(
      tab,
      text,
      options.gameSystem ?? null,
      options.sendFrom ?? character?.identifier ?? '',
      options.sendTo ?? '',
      options.portraitIndex ?? character?.selectedPortraitIndex,
      options.color ?? (character ? this.resolveColor(character, options.colorIndex ?? 0) : undefined),
      undefined,
      undefined,
      options.replyTo,
      options.quoteOf,
      character ? this.resolveBubblesOption(character, options) : (options.bubbles ?? undefined)
    );
  }

  /** The tab a line would be spoken into: the one named, else the one being read, else the first there is. */
  currentTab(identifier = ''): ChatTab | null {
    if (identifier) {
      const named = this.objectStore.get<ChatTab>(identifier);
      if (named instanceof ChatTab) return named;
    }
    return this.activeChatTab.current() ?? this.chatMessageService.chatTabs[0] ?? null;
  }

  private resolveTab(tab: ChatTab | null | undefined): ChatTab | null {
    return tab ?? this.currentTab();
  }

  private resolveColor(character: GameCharacter, colorIndex: number): string {
    return character.chatColorCode[colorIndex] ?? character.chatColorCode[0] ?? '#000000';
  }

  private resolveBubblesOption(
    character: GameCharacter,
    options: MacroSendOptions
  ): { light: string; dark: string } | undefined {
    if (options.bubbles === null) return undefined;
    return options.bubbles ?? this.resolveBubbles(character, options.colorIndex ?? 0);
  }

  private resolveBubbles(character: GameCharacter, colorIndex: number): { light: string; dark: string } {
    return {
      light: character.chatBubbleLight[colorIndex] ?? character.chatBubbleLight[0] ?? '',
      dark: character.chatBubbleDark[colorIndex] ?? character.chatBubbleDark[0] ?? '',
    };
  }
}
