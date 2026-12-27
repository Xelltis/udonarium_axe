import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { pictureEffectsSaid } from '@axe/application/character/picture-effect-label';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { HotbarOfferService, HotbarPageTaken } from '@axe/application/hotbar/hotbar-offer.service';
import { hotbarDeedName } from '@axe/application/hotbar/hotbar-slot-name';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatOfferReading, mayHandRound, mayTakeOffer, readChatOffer } from '@axe/domain/chat/chat-offer';
import { Hotbar } from '@axe/domain/hotbar/hotbar';
import { hotbarSlotColor, hotbarSlotIcon, hotbarSlotLabel } from '@axe/domain/hotbar/hotbar-appearance';
import { HotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import { readHotbarPageOffer } from '@axe/domain/hotbar/hotbar-page-offer';
import { pictureEffectChangeOf } from '@axe/domain/hotbar/hotbar-payload';
import { HOTBAR_PAGES, HOTBAR_SLOTS_PER_PAGE } from '@axe/domain/hotbar/hotbar-size';
import { HotbarSlot } from '@axe/domain/hotbar/hotbar-slot';
import { hotbarSlotNeedsCharacter } from '@axe/domain/hotbar/hotbar-slot-kind';
import { normalizePeerRole } from '@axe/domain/peer/peer-role';
import { MenuCommand, menuCommandOf } from '@axe/domain/ui/menu-command';
import { mayOpenLayoutPanel } from '@axe/domain/ui/panel-layout';
import { readPanelLayoutOffer } from '@axe/domain/ui/panel-layout-offer';
import { panelLabelKey } from '@axe/domain/ui/room-panel';
import { PanelLayoutService } from '@axe/features/panels/panel-layout.service';
import { TranslocoModule } from '@jsverse/transloco';

/** One slot of an offered page as the reader is shown it. */
interface OfferedSlotRow {
  readonly key: string;
  readonly kind: string;
  readonly label: string;
  readonly icon: string;
  readonly color: string;
  /** The piece it acts as for this reader, or empty; `speaker` where it acts as whoever they speak as. */
  readonly actor: string;
  readonly speaker: boolean;
  readonly steps: number | null;
  /** What the slot does to the effects on the piece's picture, told in a few words; empty where it leaves them alone. */
  readonly pictureEffects: string;
}

/**
 * What a line of the chat hands round, read afresh as anyone may have written it, and taken with a
 * press. A page of a hotbar shows each slot it would put, who each acts as for this reader, the
 * slots it would not take and why, and lands on a page the reader picks: an empty one, or one they
 * choose to replace. An arrangement of windows shows its frames, the panels this seat's role may not
 * open marked as passed over, and brings this screen to it. Either can be put back as it stood.
 * Nothing is taken until the reader presses, and a seat whose role may not take it is told so.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-offer-panel',
  templateUrl: './chat-offer-panel.component.html',
  host: {
    class: 'flex h-full min-h-0 flex-col gap-2 overflow-y-auto p-2 text-[12px]',
    'data-testid': 'chat-offer-panel',
  },
  imports: [TranslocoModule],
})
export class ChatOfferPanelComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly hotbarOffers = inject(HotbarOfferService);
  private readonly names = inject(PieceNameService);
  private readonly panel = inject(PanelService);
  private readonly t = inject(TRANSLATE_FN);
  protected readonly layouts = inject(PanelLayoutService);

  protected readonly pages = Array.from({ length: HOTBAR_PAGES }, (_, page) => page);

  private readonly lineId = signal('');
  private readonly chosenPage = signal<number | null>(null);
  protected readonly hotbarTaken = signal<(HotbarPageTaken & { readonly page: number }) | null>(null);
  protected readonly layoutTaken = signal(false);

  /** Shows what the line given hands round, forgetting what was taken from another. */
  show(identifier: string): void {
    this.lineId.set(identifier);
    this.chosenPage.set(null);
    this.hotbarTaken.set(null);
    this.layoutTaken.set(false);
  }

  protected readonly line = computed(() => {
    const identifier = this.lineId();
    this.objectChange.versionOf(identifier)();
    const held = this.objectStore.get(identifier);
    return held instanceof ChatMessage ? held : null;
  });

  protected readonly reading = computed<ChatOfferReading | null>(() => {
    const line = this.line();
    return line ? readChatOffer(line.offer) : null;
  });

  /** Whether this reader may take what the line hands round, and the one who said it might hand it round. */
  protected readonly mayTake = computed(() => {
    const reading = this.reading();
    if (!reading?.ok) return false;
    const said = mayHandRound(reading.kind, normalizePeerRole(this.line()?.senderRole));
    return said && mayTakeOffer(reading.kind, this.rolePermission.role());
  });

  protected readonly hotbarPage = computed(() => {
    const reading = this.reading();
    return reading?.ok && reading.kind === 'hotbarPage' ? readHotbarPageOffer(reading.body) : null;
  });

  protected readonly slotRows = computed<OfferedSlotRow[]>(() => {
    const offer = this.hotbarPage();
    if (!offer) return [];
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    return offer.slots.map(({ slotIndex, draft }) => this.slotRow(slotIndex, draft));
  });

  /** How many slots each page of the reader's bar holds now. */
  protected readonly fill = computed(() => {
    this.objectChange.collectionOf(HotbarSlot.aliasName)();
    this.objectChange.collectionOf(Hotbar.aliasName)();
    return this.hotbarOffers.pageFill();
  });

  /** The page the offer lands on: the one picked, else the first empty one, else none until one is picked. */
  protected readonly landing = computed(() => {
    const picked = this.chosenPage();
    if (picked !== null) return picked;
    const empty = this.fill().findIndex((count) => count < 1);
    return empty < 0 ? null : empty;
  });

  /** Where the offer lands, and whether it replaces slots standing there. */
  protected readonly landingState = computed(() => {
    const page = this.landing();
    return page === null ? null : { page, replaces: this.fill()[page] > 0 };
  });

  protected readonly layoutOffer = computed(() => {
    const reading = this.reading();
    return reading?.ok && reading.kind === 'panelLayout' ? readPanelLayoutOffer(reading.body) : null;
  });

  protected readonly frameRows = computed(() => {
    const seat = this.rolePermission.menuSeat();
    return (this.layoutOffer()?.frames ?? []).map((frame) =>
      frame.panels.map((name) => ({ labelKey: panelLabelKey(name), skipped: !mayOpenLayoutPanel(name, seat) }))
    );
  });

  protected pick(page: number): void {
    this.chosenPage.set(page);
    this.hotbarTaken.set(null);
  }

  protected takePage(): void {
    const offer = this.hotbarPage();
    const page = this.landing();
    if (!offer || page === null || !this.mayTake()) return;
    this.hotbarTaken.set({ ...this.hotbarOffers.take(offer, page), page });
  }

  protected putBackPage(): void {
    this.hotbarOffers.putBack();
    this.hotbarTaken.set(null);
  }

  protected takeLayout(): void {
    const offer = this.layoutOffer();
    if (!offer || !this.mayTake()) return;
    this.layoutTaken.set(this.layouts.takeOffer(offer, () => this.panel.standingFrame?.raise()));
  }

  protected putBackLayout(): void {
    this.layouts.putBack(() => this.panel.standingFrame?.raise());
    this.layoutTaken.set(false);
  }

  private slotRow(slotIndex: number, draft: HotbarSlotDraft): OfferedSlotRow {
    const actor = this.hotbarOffers.actorFor(draft);
    const payload = draft.payload;
    return {
      key: `${(slotIndex + 1) % HOTBAR_SLOTS_PER_PAGE}`,
      kind: draft.kind,
      label: hotbarSlotLabel(draft.value, draft.label, this.namedValue(draft)),
      icon: hotbarSlotIcon(draft.kind, draft.value, draft.icon, menuCommandOfDraft(draft)?.icon ?? ''),
      color: hotbarSlotColor(draft.kind, draft.color),
      actor: actor ? this.names.shown(actor) : '',
      speaker: !actor && hotbarSlotNeedsCharacter(draft.kind),
      steps: payload.kind === 'group' ? payload.steps.length : null,
      pictureEffects: this.pictureEffectsDone(draft),
    };
  }

  /** What a slot does to the effects on its piece's picture, told in a few words; empty where it leaves them alone. */
  private pictureEffectsDone(draft: HotbarSlotDraft): string {
    const change = pictureEffectChangeOf(draft.payload);
    if (!change) return '';
    if (change.kind === 'clear') return this.t('feature.character.pictureEffect.clear');
    return pictureEffectsSaid(change.code, this.t);
  }

  /** What a slot points at, by the name it was handed round with. */
  private namedValue(draft: HotbarSlotDraft): string {
    const command = menuCommandOfDraft(draft);
    if (command) return this.t(command.labelKey);
    if (draft.payload.kind === 'scene') return draft.payload.sceneName;
    const deed = { kind: draft.kind, argument: draft.value, label: draft.label, payload: draft.payload };
    return hotbarDeedName(deed, this.t) || draft.valueName;
  }
}

function menuCommandOfDraft(draft: HotbarSlotDraft): MenuCommand | null {
  return draft.payload.kind === 'menu' ? menuCommandOf(draft.payload.command.trim()) : null;
}
