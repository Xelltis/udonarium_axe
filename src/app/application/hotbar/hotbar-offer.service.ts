import { inject, Injectable } from '@angular/core';
import { ChatOfferSent, ChatOfferService } from '@axe/application/chat/chat-offer.service';
import { HotbarStoreService } from '@axe/application/hotbar/hotbar-store.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { HotbarPreferenceService } from '@axe/application/ui/hotbar-preference.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { mayTakeOffer } from '@axe/domain/chat/chat-offer';
import { HotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import {
  hotbarPageFill,
  HotbarPageOffer,
  hotbarPageOfferOf,
  landHotbarPageOffer,
  OfferedActor,
} from '@axe/domain/hotbar/hotbar-page-offer';
import { findByReference } from '@axe/domain/hotbar/hotbar-reference';
import { HotbarSlot } from '@axe/domain/hotbar/hotbar-slot';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** How taking an offered page went: how many slots it put, or why it put none. */
export type HotbarPageTaken = { readonly put: number } | { readonly refused: 'notAllowed' | 'noBar' | 'nothing' };

/**
 * Handing a page of the reader's own bar round the chat, and taking one onto it.
 *
 * Who a slot acts as goes round only for a piece the whole room may know by name; every other slot
 * goes round acting as whoever takes it speaks as. A slot taken keeps the piece it names only where
 * the reader may work that piece, so that no slot stands on the bar acting as somebody else's. What
 * is taken is ordinary slots, run as the reader's own are: the reader's role and pieces are asked
 * again each time one is pressed.
 */
@Injectable({ providedIn: 'root' })
export class HotbarOfferService {
  private readonly hotbarStore = inject(HotbarStoreService);
  private readonly preference = inject(HotbarPreferenceService);
  private readonly widgets = inject(WidgetVisibilityService);
  private readonly vision = inject(VisionService);
  private readonly objectStore = inject(ObjectStore);
  private readonly offers = inject(ChatOfferService);
  private readonly permissions = inject(RolePermissionService);
  private readonly t = inject(TRANSLATE_FN);

  /** Hands a page of the reader's own bar round the tab being read. */
  sharePage(page: number): ChatOfferSent {
    const hotbar = this.hotbarStore.own();
    const body = hotbar ? hotbarPageOfferOf(hotbar, page, (slot) => this.actorNamedToRoom(slot)) : null;
    if (!body) return { refused: 'empty' };
    const words = this.t('feature.chatOffer.words.hotbarPage', { page: page + 1, count: body.slots.length });
    return this.offers.handRound('hotbarPage', body, words);
  }

  /** How many slots each page of the reader's bar holds. */
  pageFill(): number[] {
    return hotbarPageFill(this.hotbarStore.own());
  }

  /**
   * The piece a slot of an offered page would act as for this reader: one it names that they may work
   * (`RolePermissionService.canTakeUp`), or none.
   */
  actorFor(draft: HotbarSlotDraft): GameCharacter | null {
    if (!draft.characterIdentifier.trim() && !draft.characterName.trim()) return null;
    const workable = this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter((character) => this.permissions.canTakeUp(character));
    return findByReference(workable, draft.characterIdentifier, draft.characterName)?.thing ?? null;
  }

  /**
   * Puts an offered page onto a page of the reader's bar in place of what stood there, keeping what
   * stood for `putBack`, and brings the bar out at that page.
   */
  take(offer: HotbarPageOffer, page: number): HotbarPageTaken {
    if (!mayTakeOffer('hotbarPage', PeerCursor.myRole)) return { refused: 'notAllowed' };
    if (offer.slots.length < 1) return { refused: 'nothing' };
    const hotbar = this.hotbarStore.ensureOwn();
    if (!hotbar) return { refused: 'noBar' };
    const put = hotbar.replacePage(
      page,
      landHotbarPageOffer(offer, page, (draft) => this.actorFor(draft) !== null)
    );
    this.widgets.hotbar.set(true);
    this.preference.gotoPage(page);
    return { put };
  }

  /** Puts the bar back as it stood before the first page was taken or file read since the page opened. */
  putBack(): boolean {
    return this.hotbarStore.own()?.restoreDisplaced() ?? false;
  }

  private actorNamedToRoom(slot: HotbarSlot): OfferedActor | null {
    const piece = this.objectStore.get(slot.characterIdentifier);
    if (!(piece instanceof GameCharacter) || !this.vision.mayBeNamedToRoom(piece)) return null;
    return { characterIdentifier: piece.identifier, characterName: piece.name };
  }
}
