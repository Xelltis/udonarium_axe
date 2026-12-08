import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatOfferSendRefusal, ChatOfferService } from '@axe/application/chat/chat-offer.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { transientSignal } from '@axe/application/ui/transient-signal';
import { mayHandRound } from '@axe/domain/chat/chat-offer';
import {
  defaultPanelLayoutName,
  MAX_PANEL_LAYOUT_NAME,
  MAX_PANEL_LAYOUTS,
  PanelLayout,
  panelLayoutSize,
} from '@axe/domain/ui/panel-layout';
import { PanelLayoutService } from '@axe/features/panels/panel-layout.service';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { UiIconButtonComponent } from '@axe/ui/components/icon-button/icon-button.component';
import { TranslocoModule } from '@jsverse/transloco';

/** What a row of the list is asking the reader before it does it, or the name it is being given. */
type RowAsk = { readonly id: string; readonly act: 'keepOver' | 'forget' | 'rename' };

/**
 * The panel a seat keeps arrangements of the room's panels from: a name and a button to keep the
 * panels standing now, and under them the arrangements kept, each brought back by a press of its
 * name, with buttons to keep the panels standing now over it, to rename it and to stop keeping it.
 * Keeping over one and forgetting one ask first, in the row itself. A row hands its arrangement round
 * the chat for the others to take, and once an arrangement was taken from the chat, the panels that
 * stood before can be brought back from here.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'panel-layout-panel',
  templateUrl: './panel-layout-panel.component.html',
  host: { class: 'flex h-full min-h-0 flex-col gap-2 p-2', 'data-testid': 'panel-layout-panel' },
  imports: [FormsModule, TranslocoModule, UiEmptyStateComponent, UiIconButtonComponent],
})
export class PanelLayoutPanelComponent {
  protected readonly layouts = inject(PanelLayoutService);
  private readonly panel = inject(PanelService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly chatOffers = inject(ChatOfferService);
  private readonly rolePermission = inject(RolePermissionService);

  protected readonly maxName = MAX_PANEL_LAYOUT_NAME;
  protected readonly max = MAX_PANEL_LAYOUTS;

  /** The name typed for the arrangement about to be kept. */
  protected readonly name = signal('');
  /** The name an arrangement kept with nothing typed goes by: the first `配置 n` no arrangement has. */
  protected readonly defaultName = computed(() =>
    defaultPanelLayoutName(
      this.layouts.layouts().map((layout) => layout.name),
      (number) => this.t('feature.panelLayout.defaultName', { number })
    )
  );

  protected readonly asked = signal<RowAsk | null>(null);
  /** The name being typed for the arrangement that is being renamed. */
  protected readonly renamed = signal('');

  /** How handing the last arrangement round went: the one handed round, or why it went nowhere. */
  protected readonly handed = transientSignal<
    { readonly name: string } | { readonly refused: ChatOfferSendRefusal } | null
  >(null, 4000);

  /** Whether this seat's role may hand an arrangement round the chat. */
  protected readonly mayHandRound = computed(() => mayHandRound('panelLayout', this.rolePermission.role()));

  protected sizeOf(layout: PanelLayout): number {
    return panelLayoutSize(layout);
  }

  protected asks(layout: PanelLayout, act: RowAsk['act']): boolean {
    const asked = this.asked();
    return asked?.id === layout.id && asked.act === act;
  }

  /** Keeps the panels standing now, under the name typed or the default one. */
  protected keep(): void {
    const kept = this.layouts.keep(this.name().trim().length > 0 ? this.name() : this.defaultName());
    if (kept) this.name.set('');
  }

  /**
   * Asks for an arrangement to be brought back, and has this panel's frame come in front of it once
   * it stands, as it is: neither unfolded nor turned to this tab where the reader has folded it or
   * turned it to another meanwhile.
   */
  protected apply(layout: PanelLayout): void {
    this.asked.set(null);
    this.layouts.apply(layout.id, () => this.panel.standingFrame?.raise());
  }

  /** Hands an arrangement round the chat being read, for the others to bring their screens to. */
  protected handRound(layout: PanelLayout): void {
    const words = this.t('feature.chatOffer.words.panelLayout', { name: layout.name, count: panelLayoutSize(layout) });
    const result = this.chatOffers.handRound('panelLayout', this.layouts.offerOf(layout), words);
    this.handed.show('sent' in result ? { name: layout.name } : result);
  }

  /** Brings back the panels that stood before an arrangement was taken from the chat, this panel's frame in front once they stand. */
  protected putBack(): void {
    this.layouts.putBack(() => this.panel.standingFrame?.raise());
  }

  protected ask(layout: PanelLayout, act: RowAsk['act']): void {
    if (act === 'rename') this.renamed.set(layout.name);
    this.asked.set({ id: layout.id, act });
  }

  protected cancel(): void {
    this.asked.set(null);
  }

  /** Does what the row asked about, once the reader has said yes. */
  protected confirm(layout: PanelLayout): void {
    const asked = this.asked();
    if (asked?.id !== layout.id) return;
    if (asked.act === 'keepOver') this.layouts.keepOver(layout.id);
    if (asked.act === 'forget') this.layouts.forget(layout.id);
    if (asked.act === 'rename' && !this.layouts.rename(layout.id, this.renamed())) return;
    this.asked.set(null);
  }
}
