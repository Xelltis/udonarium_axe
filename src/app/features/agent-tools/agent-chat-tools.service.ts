import { computed, inject, Injectable } from '@angular/core';
import { AgentActivity } from '@axe/application/agent/agent-activity.service';
import type { AgentHandler } from '@axe/application/agent/agent-tool-runner.service';
import { type AgentChatLine, AgentViews } from '@axe/application/agent/agent-views.service';
import { ChatLintService } from '@axe/application/chat/chat-lint.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { AgentToolError } from '@axe/core/agent/agent-error';
import { diceRolled$ } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { liftBubbleNotation } from '@axe/domain/chat/chat-bubble-notation';
import { chatInkBubbleOf, chatInkOf } from '@axe/domain/chat/chat-color';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { composeChatOutgoing } from '@axe/domain/chat/chat-outgoing';
import { speaksInPieceColors } from '@axe/domain/chat/chat-speaker-colors';
import type { ChatTab } from '@axe/domain/chat/chat-tab';
import { canSpeakInTab } from '@axe/domain/chat/chat-tab-permission';
import type { ChatDiagnostic } from '@axe/domain/chat-syntax/chat-lint';
import { lintFindingText } from '@axe/domain/chat-syntax/chat-lint-message';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { readRollLine, rollableText } from '@axe/domain/dice/dice-roll-line';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { readTurnChatCommand, turnChatCommandRest } from '@axe/domain/tabletop/turn-chat-command';
import { findOne, textArg } from '@axe/features/agent-tools/agent-lookup';
import { AgentReadTools } from '@axe/features/agent-tools/agent-read-tools.service';
import { ChatSendService } from '@axe/features/chat/chat-send.service';
import type GameSystemClass from 'bcdice/lib/game_system';

/** How long a line that rolls waits for the dice bot's answers before it is returned with what came. */
const ROLL_WAIT_MS = 3000;

/** What saying a line came to: the lines said, and the dice bot's answers to them. */
export interface AgentSaid {
  readonly lines: readonly AgentChatLine[];
  readonly dice: readonly AgentChatLine[];
  /** Said where a roll was not answered in time. */
  readonly note?: string;
}

/** A stretch of the text checked: where it starts and ends, counted in characters from 0, and what it says. */
interface AgentCheckedStretch {
  readonly from: number;
  readonly to: number;
  readonly text: string;
}

/** What checking a text before it is sent came to, as check_chat answers it. */
export interface AgentChatCheck {
  /** Whether nothing was found that will not work. */
  readonly ok: boolean;
  readonly findings: readonly (AgentCheckedStretch & {
    readonly severity: ChatDiagnostic['severity'];
    readonly code: ChatDiagnostic['code'];
    readonly message: string;
  })[];
  /** What each reference would be filled in with, where something answers it. */
  readonly references: readonly (AgentCheckedStretch & { readonly value: string })[];
  /** The cut-ins the text would start from chat. */
  readonly cut_ins: readonly (AgentCheckedStretch & { readonly name: string })[];
}

/** The pattern a dice system reads a roll by, or null for one that reads anything. */
function patternOf(system: GameSystemClass): RegExp | null {
  return (system.COMMAND_PATTERN as RegExp | undefined) ?? null;
}

/**
 * The tools that speak and roll in chat as the linked seat: a line goes the way a line typed into the
 * chat box goes, its commands and all, and is marked as the AI's for everyone to see.
 */
@Injectable({ providedIn: 'root' })
export class AgentChatTools {
  private readonly read = inject(AgentReadTools);
  private readonly views = inject(AgentViews);
  private readonly chat = inject(ChatMessageService);
  private readonly chatSend = inject(ChatSendService);
  private readonly speakers = inject(ChatSpeakerService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly lint = inject(ChatLintService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly activity = inject(AgentActivity);

  readonly handlers: Readonly<Record<string, AgentHandler>> = {
    send_chat: (args, { signal }) =>
      this.say(textArg(args, 'text'), textArg(args, 'as'), textArg(args, 'tab'), textArg(args, 'to'), signal, true),
    roll_dice: async (args, { signal }) => {
      const command = textArg(args, 'command').trim();
      const system = await DiceBot.loadGameSystemAsync(this.read.diceSystem());
      const dicebot = this.objectStore.get<DiceBot>('DiceBot');
      const alreadySecret = dicebot instanceof DiceBot && dicebot.checkSecretDiceCommand(system, command);
      const line = args['secret'] === true && !alreadySecret ? `S${command}` : command;
      if (!this.rollsIn(line, system)) {
        throw new AgentToolError(
          'invalid_input',
          `The dice system does not read ${command} as a roll. Check the command.`
        );
      }
      return this.say(line, textArg(args, 'as'), textArg(args, 'tab'), '', signal, true);
    },
    check_chat: (args) =>
      this.check(textArg(args, 'text'), textArg(args, 'as'), textArg(args, 'tab'), args['palette'] === true),
  };

  /**
   * Says a line as the seat or one of its pieces, and waits a while for the dice bot's answer where it
   * rolls. A line the AI says as its own speech (`speaks`), rather than one a tool says for it, is where
   * it is shown typing next (`AgentActivity.voice`). The line sits in the bubble written in it,
   * `[吹き出し:桃]`, which is lifted out before the rest is read, or else in the colour the speaker speaks in and
   * its bubble, as the chat box says a line.
   */
  async say(
    written: string,
    as: string,
    tabName: string,
    to: string,
    signal?: AbortSignal,
    speaks = false
  ): Promise<AgentSaid> {
    const { text, color: bubble, ink } = liftBubbleNotation(written);
    const turn = readTurnChatCommand(text);
    if (turn && turnChatCommandRest(text, turn).length > 0) {
      throw new AgentToolError(
        'invalid_input',
        'A turn command is said on a line of its own: send the command, then the rest with another send_chat. ' +
          'To move the round on, use advance_turn.'
      );
    }
    const tab = this.spokenIn(tabName);
    const sendFrom = this.speakerOf(as);
    const sendTo = to ? this.recipientOf(to) : '';
    const gameSystem = await DiceBot.loadGameSystemAsync(this.read.diceSystem());
    const rolls = this.rollsIn(text, gameSystem);
    const outgoing = composeChatOutgoing({
      text,
      gameSystem,
      sendFrom,
      sendTo,
      portraitIndex: 0,
      color: ink ?? chatInkOf(this.colorsOf(sendFrom)),
      bubbles: bubble ? { light: bubble, dark: bubble } : chatInkBubbleOf(this.colorsOf(sendFrom)),
      replyTo: '',
      quoteOf: '',
      toTicker: false,
    });

    const sent: string[] = [];
    const stop = this.objectChange.messageAdded$.subscribe(({ messageIdentifier }) => sent.push(messageIdentifier));
    try {
      this.chat.asAiWords(() => this.chatSend.send(tab, outgoing));
    } finally {
      stop();
    }
    const lines = sent.map((id) => this.lineOf(id)).filter((line): line is AgentChatLine => line !== null);
    if (lines.length === 0) throw new AgentToolError('failed', 'The line was not said.');
    if (speaks) this.activity.spoke({ tab: tab.identifier, speaker: sendFrom, to: sendTo });
    const dice = rolls ? await this.answersTo(sent, signal) : [];
    if (rolls && dice.length < sent.length) {
      return {
        lines,
        dice,
        note: 'Not every roll was answered yet. A late answer comes in wait_for_events; do not roll again.',
      };
    }
    return { lines, dice };
  }

  /**
   * Checks a text as the chat box checks one being typed, or the palette one being written, as said by
   * the speaker in the tab it would be said in, refused where saying it would be: through the same
   * check, against the room as it stands, once the dice system the text would be rolled under is here.
   * Nothing is said or rolled, and the seat is shown to nobody as typing.
   */
  private async check(text: string, as: string, tabName: string, palette: boolean): Promise<AgentChatCheck> {
    const tab = this.spokenIn(tabName);
    const sendFrom = this.speakerOf(as);
    const gameType = this.read.diceSystem();
    await DiceBot.loadGameSystemAsync(gameType);
    const session = this.lint.watch({
      text: computed(() => text),
      sendFrom: computed(() => sendFrom),
      gameType: computed(() => gameType),
      mode: palette ? 'palette' : 'chat',
      tabIdentifier: computed(() => tab.identifier),
    });
    const stretch = (range: { from: number; to: number }): AgentCheckedStretch => ({
      from: range.from,
      to: range.to,
      text: text.slice(range.from, range.to),
    });
    const findings = session.diagnostics().map((found) => ({
      ...stretch(found),
      severity: found.severity,
      code: found.code,
      message: lintFindingText(found, this.t),
    }));
    const annotations = session.annotations();
    return {
      ok: findings.every((found) => found.severity !== 'error'),
      findings,
      references: annotations
        .filter((note) => note.kind === 'value')
        .map((note) => ({ ...stretch(note), value: note.label })),
      cut_ins: annotations
        .filter((note) => note.kind === 'cutIn')
        .map((note) => ({ ...stretch(note), name: note.label })),
    };
  }

  /** Whose colours a line said as `sendFrom` is said in, as the chat box has it (see `speaksInPieceColors`). */
  private colorsOf(sendFrom: string): GameCharacter | PeerCursor | null {
    const speaker = this.objectStore.get(sendFrom);
    return speaksInPieceColors(speaker, PeerCursor.myRole) ? speaker : PeerCursor.myCursor;
  }

  /** The chat tab a line goes to, which this seat must be let speak in, as the chat box lets it. */
  private spokenIn(tabName: string): ChatTab {
    const tab = this.read.tab(tabName);
    if (!canSpeakInTab(tab, PeerCursor.mySeat)) {
      throw new AgentToolError('not_allowed', `This seat may not speak in the chat tab ${tab.name}.`);
    }
    return tab;
  }

  /**
   * Who says the line: the seat, or a piece it sees whose sheet it may open and that the room lets it
   * speak as. A line said as a piece reads that piece's sheet where it refers to a value and writes it
   * where it changes a resource, so a piece whose sheet the seat is not shown is not spoken as.
   */
  private speakerOf(as: string): string {
    if (as === '' || as.toLowerCase() === 'self') return PeerCursor.myCursor?.identifier ?? '';
    const piece = this.read.piece(as);
    if (!this.views.sheetOpen(piece)) {
      throw new AgentToolError(
        'not_allowed',
        `This seat may not open the sheet of ${this.views.nameOf(piece)}, so it does not speak as it.`
      );
    }
    if (!this.speakers.maySpeakAs(piece.identifier)) {
      throw new AgentToolError(
        'not_allowed',
        `The room keeps this seat to speaking as its own pieces and those everyone may use, so it does not speak as ${this.views.nameOf(piece)}. Speak as self, or as one of those.`
      );
    }
    return piece.identifier;
  }

  /**
   * Whom a whisper is to: a seat by its name, or the seat that owns a piece this seat sees. A piece
   * no other seat here owns is refused, since a whisper to it would reach nobody.
   */
  private recipientOf(name: string): string {
    const seats = this.objectStore.getObjects<PeerCursor>(PeerCursor);
    const seat = seats.find((cursor) => cursor.name === name.trim());
    if (seat) return seat.identifier;
    const pieces = this.views.visiblePieces();
    const piece = findOne(
      pieces,
      name,
      (each) => each.identifier,
      (each) => this.views.nameOf(each),
      'seat or piece'
    );
    const owner = piece.owner ? PeerCursor.findByUserId(piece.owner) : null;
    if (!owner || owner.userId === PeerCursor.myCursor?.userId) {
      throw new AgentToolError(
        'invalid_input',
        `No other seat here owns ${this.views.nameOf(piece)}, so a whisper to it would reach nobody. Whisper to a seat by its name.`
      );
    }
    return owner.identifier;
  }

  /**
   * Whether a line holds a roll the dice system reads: one its pattern takes, and that it evaluates to
   * a result, as the dice bot does before it answers. The pattern of the plain dice bot takes almost
   * any text, so the pattern alone would wait on lines that roll nothing. The system is to be the one
   * loaded: what stands in for one not fetched yet evaluates nothing, and would have no line roll.
   */
  private rollsIn(text: string, system: GameSystemClass): boolean {
    const rollText = readRollLine(rollableText(text)).rollText;
    const pattern = patternOf(system);
    if (rollText.length < 1 || (pattern !== null && !pattern.test(rollText))) return false;
    try {
      return system.eval(rollText) !== null;
    } catch {
      return false;
    }
  }

  /** The dice bot's answers to some lines, as they come, giving up after a while. */
  private answersTo(sources: readonly string[], signal?: AbortSignal): Promise<AgentChatLine[]> {
    return new Promise((resolve) => {
      const answers: string[] = [];
      const finish = () => {
        clearTimeout(timer);
        stop();
        signal?.removeEventListener('abort', finish);
        resolve(answers.map((id) => this.lineOf(id)).filter((line): line is AgentChatLine => line !== null));
      };
      const stop = diceRolled$.subscribe(({ sourceMessageIdentifier, resultMessageIdentifier }) => {
        if (!sources.includes(sourceMessageIdentifier)) return;
        answers.push(resultMessageIdentifier);
        if (answers.length >= sources.length) finish();
      });
      const timer = setTimeout(finish, ROLL_WAIT_MS);
      signal?.addEventListener('abort', finish);
    });
  }

  private lineOf(identifier: string): AgentChatLine | null {
    const message = this.objectStore.get<ChatMessage>(identifier);
    return message instanceof ChatMessage ? this.views.chatLine(message) : null;
  }
}
