import { ComponentRef, DestroyRef, effect, inject, Injectable, Type, untracked } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { ObjectStore } from '@axe/core/sync/object-store';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { CardStack } from '@axe/domain/card/card-stack';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { HandDragService } from '@axe/features/card/hand-rail/hand-drag.service';
import type { HandDragGhostComponent } from '@axe/features/card/hand-rail/hand-drag-ghost.component';

/**
 * What the cards do on their own, outside any panel.
 *
 * It lets go of the decks a seat made a guest was looking through. A seat looking through a deck's
 * cards holds the deck, which tells everyone it is being looked at. Made a guest, the seat closes the
 * list but may not write that it let go, so the game master's screen does it for it.
 *
 * It also draws the card carried out of a hand in the window it is carried over, where that is one a
 * list of the hands was moved out into: the app's own ghost stands in its own page alone, so one is
 * put into that window's layer while a card is carried there and taken away as it is let go of. The
 * ghost is fetched the first time a card is carried into such a window.
 */
@Injectable({ providedIn: 'root' })
export class CardEventHandlerService {
  private readonly objectStore = inject(ObjectStore);
  private readonly overlays = inject(OverlayLayers);
  private readonly drag = inject(HandDragService);
  /** The ghost's component, once it has been fetched. */
  private ghost: Type<HandDragGhostComponent> | null = null;
  private destroyed = false;

  /** The ghost put into a window of its own for the card carried there, and the page it stands in. */
  private windowGhost: { readonly page: Document; readonly ref: ComponentRef<HandDragGhostComponent> } | null = null;

  constructor() {
    inject(ObjectChangeService).onObjectChangedForAlias(
      [PeerCursor.aliasName],
      (event) => {
        if (!PeerCursor.isMyselfGameMaster) return;
        const cursor = this.objectStore.get<PeerCursor>(event.identifier);
        if (!cursor || cursor.role !== PeerRole.Guest || cursor.userId.length < 1) return;
        for (const stack of this.objectStore.getObjects(CardStack)) {
          if (stack.owner === cursor.userId) stack.owner = '';
        }
      },
      inject(DestroyRef)
    );

    effect(() => {
      const page = this.drag.page();
      untracked(() => this.drawCarriedCardOver(page));
    });
    inject(DestroyRef).onDestroy(() => {
      this.drawCarriedCardOver(null);
      this.destroyed = true;
    });
  }

  /**
   * Keeps a ghost in the window of the page a card is carried over, where that is a window of its own,
   * and none in any other: the main page's ghost is the app's own, and a window with no layer holds
   * none. Until the ghost has been fetched, it is fetched and put in the page the card is carried over
   * once it arrives.
   */
  private drawCarriedCardOver(page: Document | null): void {
    if (this.windowGhost && this.windowGhost.page === page) return;
    const gone = this.windowGhost;
    this.windowGhost = null;
    if (gone && !gone.ref.hostView.destroyed) gone.ref.destroy();
    const layer = page ? this.overlays.layerFor(page) : null;
    if (!page || !layer) return;
    const ghost = this.ghost;
    if (!ghost) {
      void trackLazyLoad(import('@axe/features/card/hand-rail/hand-drag-ghost.component')).then(
        (m) => {
          this.ghost = m.HandDragGhostComponent;
          if (!this.destroyed) this.drawCarriedCardOver(untracked(this.drag.page));
        },
        () => undefined
      );
      return;
    }
    const ref = layer.createComponent(ghost, { index: layer.length, injector: layer.injector });
    this.windowGhost = { page, ref };
  }
}
