import { inject, Injectable } from '@angular/core';
import { diceBotUnreachable$, diceRolled$, serverRollUnanswered$ } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ChatMessage } from '@axe/domain/chat/chat-message';

/** How long the dice bot's answer to a line is waited for before the line is taken as unanswered. */
export const ROLL_ANSWER_WAIT_MS = 30_000;

/**
 * Hears the dice bot's answer to a line this seat sends, as a switch does to learn whether a roll it
 * made passed.
 *
 * The answer comes from this seat's dice bot, or from the room server where one rolls the dice, in
 * either case after the line has gone. What is heard is listened for from before the line is sent,
 * so an answer that comes back before the sending is done is not missed.
 */
@Injectable({ providedIn: 'root' })
export class RollAnswerService {
  private readonly objectStore = inject(ObjectStore);

  /**
   * Sends a line by the function given and answers with the dice bot's answer to it. Null where
   * nothing was sent, where the line goes unrolled because its game system could not be fetched or
   * the room server would not roll it, and where nothing answers it in time. A line answered more
   * than once, once for each piece it is aimed at, answers with the first.
   */
  async sendAndHear(
    send: () => Promise<ChatMessage | null>,
    waitMs = ROLL_ANSWER_WAIT_MS
  ): Promise<ChatMessage | null> {
    const heard = new Map<string, string | null>();
    let answer: ((source: string, result: string | null) => void) | null = null;
    const hear = (source: string, result: string | null): void => {
      if (answer) answer(source, result);
      else if (!heard.has(source)) heard.set(source, result);
    };
    const stops = [
      diceRolled$.subscribe((event) => hear(event.sourceMessageIdentifier, event.resultMessageIdentifier)),
      diceBotUnreachable$.subscribe((event) => hear(event.messageIdentifier, null)),
      serverRollUnanswered$.subscribe((event) => hear(event.messageIdentifier, null)),
    ];
    try {
      const sent = await send();
      if (!sent) return null;
      const already = heard.get(sent.identifier);
      if (already !== undefined) return this.messageOf(already);
      return await new Promise<ChatMessage | null>((resolve) => {
        const timer = setTimeout(() => resolve(null), waitMs);
        answer = (source, result) => {
          if (source !== sent.identifier) return;
          clearTimeout(timer);
          resolve(this.messageOf(result));
        };
      });
    } finally {
      for (const stop of stops) stop();
    }
  }

  private messageOf(identifier: string | null): ChatMessage | null {
    if (identifier === null) return null;
    const message = this.objectStore.get<ChatMessage>(identifier);
    return message instanceof ChatMessage ? message : null;
  }
}
