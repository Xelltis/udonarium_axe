import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AbsentHand, CardGameService } from '@axe/application/card/card-game.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ImageService } from '@axe/application/storage/image.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { closeWhenOffTheTable } from '@axe/application/ui/close-when-off-the-table';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card, type CardSideShown } from '@axe/domain/card/card';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { buildCardReceiverMenu } from '@axe/features/card/hand-rail/hand-card-context-menu';
import { CardFacePreviewComponent } from '@axe/ui/components/card-face-preview/card-face-preview.component';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

export interface HandDrawTarget {
  userId: string;
  name: string;
  count: number;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'hand-draw-panel',
  templateUrl: './hand-draw-panel.component.html',
  host: { class: 'text-ui-text block h-full overflow-y-auto p-3' },
  imports: [TextTooltipDirective, CardFacePreviewComponent, UiEmptyStateComponent, TranslocoModule],
})
export class HandDrawPanelComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly imageService = inject(ImageService);
  private readonly cardGame = inject(CardGameService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly confirm = inject(ConfirmService);
  private readonly t = inject(TRANSLATE_FN);

  constructor() {
    closeWhenOffTheTable();
  }

  readonly selectedUserId = signal('');

  /** The other participants holding cards to draw from, as they come and go from the room. */
  readonly targets = computed<HandDrawTarget[]>(() => {
    this.objectChange.networkVersion();
    this.objectChange.collectionOf(Card.aliasName)();
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    const myUserId = this.cardGame.myUserId();
    return this.cardGame
      .participants()
      .filter((cursor) => cursor.userId !== myUserId)
      .map((cursor) => ({
        userId: cursor.userId,
        name: cursor.name,
        count: this.cardGame.handCardsOf(cursor.userId).length,
      }))
      .filter((target) => target.count > 0);
  });

  readonly selected = computed<HandDrawTarget | null>(
    () => this.targets().find((target) => target.userId === this.selectedUserId()) ?? null
  );

  readonly cards = computed<Card[]>(() => {
    const userId = this.selectedUserId();
    if (userId.length < 1) return [];
    this.objectChange.collectionOf(Card.aliasName)();
    const cards = this.cardGame.handCardsOf(userId);
    for (const card of cards) this.objectChange.versionOf(card.identifier)();
    return cards;
  });

  /**
   * The hands still held for people who have left the room, which only the game master is shown, to
   * hand them over to somebody still here; on a room server, those held for a guest too, as one is
   * made one or comes back from being one.
   */
  readonly absentHands = computed<AbsentHand[]>(() => {
    this.objectChange.trackMyCursor();
    if (!this.rolePermission.canEditShared()) return [];
    this.objectChange.collectionOf(Card.aliasName)();
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    for (const card of this.objectStore.getObjects<Card>(Card)) this.objectChange.versionOf(card.identifier)();
    for (const cursor of this.objectStore.getObjects<PeerCursor>(PeerCursor)) {
      this.objectChange.versionOf(cursor.identifier)();
    }
    return this.cardGame.absentHands();
  });

  /**
   * Opens the choice of who an absent player's hand goes to, under the button that asked, and hands it
   * over once the game master confirms.
   */
  openHandOverMenu(event: MouseEvent, hand: AbsentHand): void {
    event.stopPropagation();
    const box = event.currentTarget instanceof Element ? event.currentTarget.getBoundingClientRect() : null;
    const at = box ? { x: box.left, y: box.bottom + 2 } : { x: event.clientX, y: event.clientY };
    const menu = buildCardReceiverMenu(this.cardGame.participants(), (userId) => void this.handOver(hand, userId));
    this.contextMenuService.open(at, menu, this.t('feature.card.drawPanel.handOverTo'));
  }

  private async handOver(hand: AbsentHand, toUserId: string): Promise<void> {
    const receiver = this.cardGame.participants().find((seat) => seat.userId === toUserId);
    if (!receiver) return;
    const question = this.t('feature.card.drawPanel.handOverConfirm', {
      from: hand.name,
      to: receiver.name,
      count: hand.count,
    });
    if (!(await this.confirm.ask(question))) return;
    this.cardGame.handOverAbsentHand(hand.userId, toUserId);
  }

  /**
   * The URL of the side of a card in another player's hand that is shown: its front where its holder
   * has shown it to everyone, its back otherwise; the empty image where the card has no such side.
   */
  shownImageUrl(card: Card): string {
    this.objectChange.fileVersion();
    return this.imageService.getEmptyOr(card.isFront ? card.frontImage : card.backImage).url;
  }

  /** The side of a card in another player's hand that is shown, which decides the words laid over it. */
  shownSide(card: Card): CardSideShown {
    return card.isFront ? 'front' : 'back';
  }

  /** Opens the hand of the player the user picked from the list. */
  select(userId: string): void {
    this.selectedUserId.set(userId);
  }

  /** Goes back to the player list, where the panel also returns once the picked hand runs out. */
  clearSelection(): void {
    this.selectedUserId.set('');
  }

  /**
   * Takes the clicked card from the selected player's hand into the local player's hand.
   *
   * The card game service announces the draw in chat. The panel goes back to the player list when
   * that player has no cards left, and nothing happens when no player is selected.
   */
  draw(card: Card): void {
    const target = this.selected();
    if (!target) return;
    this.cardGame.drawFromHand(card, target.name);
    if (this.cardGame.handCardsOf(target.userId).length < 1) this.clearSelection();
  }
}
