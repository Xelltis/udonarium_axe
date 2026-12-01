import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PanelService } from '@axe/application/ui/panel.service';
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
 * Keeping over one and forgetting one ask first, in the row itself.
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
