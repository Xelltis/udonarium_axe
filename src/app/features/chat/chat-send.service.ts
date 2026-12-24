import { inject, Injectable } from '@angular/core';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { LineAimService } from '@axe/application/chat/line-aim.service';
import { TurnChatCommandService } from '@axe/application/turn/turn-chat-command.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { aimedAt, aimedAtNamesOf, aimLine } from '@axe/domain/chat/character-macro';
import { liftBubbleNotation } from '@axe/domain/chat/chat-bubble-notation';
import { ChatMessageTargetContext } from '@axe/domain/chat/chat-message';
import { ChatOutgoing } from '@axe/domain/chat/chat-outgoing';
import { evaluateCharacterReferences } from '@axe/domain/chat/chat-palette';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { canRoleSpeakTab } from '@axe/domain/chat/chat-tab-permission';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ChatTickerSelectionService } from '@axe/features/chat/chat-ticker-selection.service';

/**
 * Says a line typed into a chat input, as the chat window does, so that every window with an input
 * sends a line the same way: its references filled in, aimed at the targets, stamped and shown on
 * the ticker as asked.
 */
@Injectable({ providedIn: 'root' })
export class ChatSendService {
  private readonly chatMessageService = inject(ChatMessageService);
  private readonly objectStore = inject(ObjectStore);
  private readonly chatTickerSelection = inject(ChatTickerSelectionService);
  private readonly turnCommands = inject(TurnChatCommandService);
  private readonly lineAim = inject(LineAimService);

  /** Who the line is spoken as. Speaking as yourself rather than as a piece leaves nothing to read. */
  private speakingCharacterOf(sendFrom: string): GameCharacter | null {
    const object = this.objectStore.get(sendFrom);
    return object instanceof GameCharacter ? object : null;
  }

  /**
   * Sends a line from a chat input to a tab.
   *
   * Character references in the text are filled in from the speaker. A line that targets characters,
   * as typed or once the speaker's references in it are filled in (see `aimLine`), is sent once for
   * each piece it goes to (see `LineAimService.aim`), filled in against that piece and tagged with
   * its name, with the parts that change the speaker's own resources or buffs taken out after the
   * first copy so they apply once, or once for them all where it is aimed at them all at once, as
   * `t:範囲` aims it (see `aimedAt`), after the line telling what a draw among them was made from and
   * drew where it draws; where it goes to none, what is said in its place tells why. Nothing is sent when
   * the reader may not speak in the tab, nor as a piece they may not say lines as
   * (`ChatMessageService.maySendAs`). A line marked for the ticker is also shown there. A stamp
   * with nothing said goes as a line of its own, with nothing read out of the words standing in for
   * it; a stamp with words goes under them, the line going through all the rest as any line does.
   * A line that opens with a round command, `&T`, is said as the command, which moves the round,
   * and then as the rest (see `TurnChatCommandService.say`); the stamp, what the line answers and
   * quotes, the ticker and how the line is staged go with the last of them said. A bubble's colour
   * written in the line, `[吹き出し:桃]`, is lifted out of it before anything else is read (see
   * `liftBubbleNotation`), for a command to be read wherever it was written, and every line said of it
   * sits in that bubble in place of the one the input gave, written in the colour given with it if any.
   */
  send(tab: ChatTab | null, written: ChatOutgoing): void {
    if (!tab) return;
    if (!canRoleSpeakTab(tab, PeerCursor.myRole)) return;
    const lifted = liftBubbleNotation(written.text);
    const value = lifted.color
      ? {
          ...written,
          text: lifted.text,
          messBubbleLight: lifted.color,
          messBubbleDark: lifted.color,
          messColor: lifted.ink ?? written.messColor,
        }
      : written;
    if (this.chatMessageService.sendLoneStamp(tab, value)) return;
    this.turnCommands.say(value.text, value.sendFrom, tab, (text, last) =>
      this.sayLine(
        tab,
        last
          ? { ...value, text }
          : { ...value, text, stamp: undefined, replyTo: '', quoteOf: '', toTicker: false, vnEmote: undefined }
      )
    );
  }

  /** Says one line, its references filled in and aimed at the targets, as {@link send} tells. */
  private sayLine(tab: ChatTab, value: ChatOutgoing): void {
    let outtext = '';
    const messageTargetContext: ChatMessageTargetContext[] = [];

    const speaker = this.speakingCharacterOf(value.sendFrom);
    const attachmentImageIdentifiers: string[] = [];
    const appendAttachmentImages = (identifiers: string[]) => {
      for (const identifier of identifiers) {
        if (!attachmentImageIdentifiers.includes(identifier)) attachmentImageIdentifiers.push(identifier);
      }
    };
    const fillIn = (text: string, target?: GameCharacter): string => {
      if (!speaker && !target) return text;
      const evaluated = evaluateCharacterReferences(text, speaker, target);
      appendAttachmentImages(evaluated.attachmentImageIdentifiers);
      return evaluated.text;
    };

    const aim = this.lineAim.aim(value.text, speaker);
    const aimed = aimLine(value.text, speaker, aimedAtNamesOf(aim.targets));
    if (aimed.targeted) {
      if (aim.targets.length === 0) {
        outtext += aim.refusal;
      } else {
        appendAttachmentImages(aimed.attachmentImageIdentifiers);
        const sent = aimedAt(aimed, aim.targets, fillIn);
        outtext = aim.drawn ? `${aim.drawn}\n${sent.text}` : sent.text;
        messageTargetContext.push(...sent.contexts);
      }
    } else {
      outtext = fillIn(value.text);
      messageTargetContext.push({ text: outtext, object: null });
    }
    const sent = this.chatMessageService.sendMessage(
      tab,
      outtext,
      value.gameSystem,
      value.sendFrom,
      value.sendTo,
      value.portraitIndex,
      value.messColor,
      messageTargetContext,
      attachmentImageIdentifiers,
      value.replyTo,
      value.quoteOf,
      { light: value.messBubbleLight ?? '', dark: value.messBubbleDark ?? '' },
      value.vnEmote,
      value.stamp,
      value.targetNumber
    );
    if (sent && value.toTicker) this.chatTickerSelection.showMessage(sent.identifier);
  }
}
