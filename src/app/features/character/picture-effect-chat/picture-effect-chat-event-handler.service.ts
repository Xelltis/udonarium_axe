import { DestroyRef, inject, Injectable } from '@angular/core';
import { type PictureEffectReach, PictureEffectService } from '@axe/application/character/picture-effect.service';
import { resourceEditMessage$ } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pictureEffectAskedInRoom, pictureLookBearerOf, pictureLookOf } from '@axe/domain/character/picture-look-of';
import { ChatMessage, ChatMessageTargetContext } from '@axe/domain/chat/chat-message';
import { looksAskedIn } from '@axe/domain/effect/effect-chat-token';

/**
 * Lays the look a line of chat asks for, `《見た目:毒》`, on the pictures of pieces, changes one family
 * of their effects, `《見た目:震える》` or `《見た目:動き:なし》`, or takes them all off with
 * `《見た目:なし》`.
 *
 * A line aimed at targets with `t:` lays it on the pieces it is aimed at, and any other on the piece
 * that spoke; a part's body takes it, as a part shows its body's effects. A line asks for one look,
 * its first, read against the states the room lists (see `pictureEffectAskedInRoom`); words that
 * name none of the looks lay nothing.
 *
 * Only the seat that said the line lays it, once: the effects are kept on the piece and travel from
 * there. The line keeps the look its speaker shows once it is laid, so one that lays a look on its
 * speaker shows that look. A seat lays it only on the pieces it may change the effects of (`PictureEffectService`):
 * those it may handle, and any piece a line it may aim at targets is aimed at, as such a line changes
 * the values and the buffs of any piece it is aimed at. Like a buff a line lays, the look is laid
 * whoever may read the line, and nothing is said of it nor heard.
 */
@Injectable({ providedIn: 'root' })
export class PictureEffectChatEventHandlerService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly objectStore = inject(ObjectStore);
  private readonly pictureEffects = inject(PictureEffectService);

  constructor() {
    resourceEditMessage$.subscribe((event) => {
      const message = this.objectStore.get<ChatMessage>(event.messageIdentifier);
      if (!(message instanceof ChatMessage) || !message.isSendFromSelf || message.isSystem) return;
      const [words] = looksAskedIn(message.text);
      if (words === undefined) return;
      const asked = pictureEffectAskedInRoom(words);
      if (asked.kind !== 'change') return;

      const aimed = (event.messageTargetContext ?? [])
        .map((entry) => (entry as ChatMessageTargetContext).object)
        .filter((object): object is GameCharacter => object instanceof GameCharacter);
      const sender = this.objectStore.get(message.sendFrom);
      const reach: PictureEffectReach = aimed.length > 0 ? 'aimed' : 'hand';
      const pieces = aimed.length > 0 ? aimed : sender instanceof GameCharacter ? [sender] : [];
      const bearers = new Set(pieces.map((piece) => pictureLookBearerOf(piece)));
      const speaker = sender instanceof GameCharacter ? sender : null;
      const said = speaker ? pictureLookOf(speaker) : '';
      for (const bearer of bearers) if (bearer) this.pictureEffects.apply(bearer, asked.change, reach);
      if (speaker) this.restamp(message, speaker, said);
    }, this.destroyRef);
  }

  /**
   * Has the line keep the look its speaker shows once the line has laid what it asks for, where that
   * is not the look the speaker showed as it was said, which the line kept: a line that lays a look on
   * its speaker shows it, as the lines after it do. Nothing is written where the look did not change.
   */
  private restamp(message: ChatMessage, speaker: GameCharacter, said: string): void {
    const look = pictureLookOf(speaker);
    if (look !== said) message.pictureEffects = look;
  }
}
