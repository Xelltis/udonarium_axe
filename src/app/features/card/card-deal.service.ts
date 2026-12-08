import { inject, Injectable } from '@angular/core';
import { CardGameService, DealResult } from '@axe/application/card/card-game.service';
import { CardHandsService } from '@axe/application/card/card-hands.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { Network } from '@axe/core/network/network';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { getAuthorityPeerId } from '@axe/core/network/peer-context-source';
import { CardStack } from '@axe/domain/card/card-stack';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/**
 * Deals a stack out from the screen, to everyone or to the participants picked, and keeps who the
 * last deal picked here left out, for as long as this browser stays in the same room. The choice is
 * this seat's alone: it is neither stored nor sent.
 */
@Injectable({ providedIn: 'root' })
export class CardDealService {
  private readonly cardGame = inject(CardGameService);
  private readonly cardHands = inject(CardHandsService);
  private readonly confirm = inject(ConfirmService);
  private readonly t = inject(TRANSLATE_FN);

  private leftOutRoom = '';
  private leftOutSeats: ReadonlySet<string> = new Set();

  /**
   * Deals the whole stack out, to every participant through {@link CardGameService.dealAll} or, given
   * `to`, to the hands of those holders, participants' and characters', through
   * {@link CardHandsService.dealTo}. Asked first when some cards are face down to this
   * seat on a room server, as their jokers cannot be told apart and go out with the rest; a player
   * there is pointed to the GM, who holds every face. Null where the question is turned down.
   */
  async deal(stack: CardStack, to?: readonly string[]): Promise<DealResult | null> {
    if (stack.cards.some((card) => card.isFaceWithheld)) {
      const gameMasterHoldsThem =
        getAuthorityPeerId() !== null && !isNetworkIsolated() && !PeerCursor.isMyselfGameMaster;
      const askGm = gameMasterHoldsThem ? this.t('feature.cardStack.message.dealWithheldAskGm') : '';
      const asked = { message: this.t('feature.cardStack.message.dealWithheld', { askGm }), about: stack };
      if (!(await this.confirm.ask(asked))) return null;
    }
    return to ? this.cardHands.dealTo(stack, to) : this.cardGame.dealAll(stack);
  }

  /** The user ids the last deal picked in the room this browser is in left out; none before one, or in another room. */
  leftOut(): ReadonlySet<string> {
    return this.leftOutRoom === this.roomNow() ? this.leftOutSeats : new Set();
  }

  /** Keeps the user ids a deal just picked left out, for the next deal picked in this room. */
  rememberLeftOut(userIds: Iterable<string>): void {
    this.leftOutRoom = this.roomNow();
    this.leftOutSeats = new Set(userIds);
  }

  private roomNow(): string {
    return Network.peerContext?.roomId ?? '';
  }
}
