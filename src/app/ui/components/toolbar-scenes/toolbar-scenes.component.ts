import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ContextMenuPoint, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { TOOLBAR_CHOICES, ToolbarSceneService, ToolbarTurnedTo } from '@axe/application/ui/toolbar-scene.service';
import { buildToolbarScenesContextMenu } from '@axe/ui/components/toolbar-scenes/toolbar-scenes-context-menu';
import { TranslocoModule } from '@jsverse/transloco';

/** What each choice of a toolbar's tabs is called, wherever the tabs are drawn. */
export const TOOLBAR_CHOICE_LABEL_KEYS: Readonly<Record<ToolbarTurnedTo, string>> = {
  all: 'app.fab.sceneAll',
  prepare: 'app.fab.scenePrepare',
  play: 'app.fab.scenePlay',
  battle: 'app.fab.sceneBattle',
  stage: 'app.fab.sceneStage',
};

/**
 * The switch a toolbar carries between the scenes of play: the whole toolbar as it has always been
 * drawn, or the lineup for one scene.
 *
 * Its `⋯`, and a right click or a long press on the tabs, open how this browser draws the toolbar.
 * The `⋯` stays when the tabs are put away, as the way to bring them back.
 */
@Component({
  selector: 'ui-toolbar-scenes',
  templateUrl: './toolbar-scenes.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'contents' },
})
export class UiToolbarScenesComponent {
  protected readonly scenes = inject(ToolbarSceneService);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly pointers = inject(PointerDeviceService);
  private readonly t = inject(TRANSLATE_FN);
  protected readonly choices = TOOLBAR_CHOICES;
  protected readonly labelKeys = TOOLBAR_CHOICE_LABEL_KEYS;

  /** Asks the toolbar to open the arrangement of the lineup it draws now, which only it knows how to. */
  readonly arrange = output<void>();

  /** Opens the toolbar's settings under the `⋯` pressed. */
  protected openMenuBelow(button: HTMLElement): void {
    const bounds = button.getBoundingClientRect();
    this.openMenu({ x: bounds.left, y: bounds.bottom });
  }

  /** Opens the toolbar's settings where a right click or a long press on the tabs was. */
  protected onContextMenu(event: MouseEvent): void {
    if (!this.pointers.isAllowedToOpenContextMenu) return;
    event.preventDefault();
    event.stopPropagation();
    this.openMenu({ ...this.pointers.pointers[0] });
  }

  private openMenu(at: ContextMenuPoint): void {
    const actions = buildToolbarScenesContextMenu(
      { tabs: this.scenes.tabs(), follows: this.scenes.follows(), names: this.scenes.names() },
      {
        setTabs: (tabs) => this.scenes.setTabs(tabs),
        setFollows: (follows) => this.scenes.setFollows(follows),
        setNames: (names) => this.scenes.setNames(names),
        arrange: () => this.arrange.emit(),
      },
      this.t
    );
    this.contextMenu.open(at, actions, this.t('app.fab.sceneMenu'), { forGuests: true });
  }
}
