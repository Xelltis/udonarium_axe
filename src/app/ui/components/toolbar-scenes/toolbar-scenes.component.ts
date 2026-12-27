import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import {
  type ContextMenuAction,
  type ContextMenuPoint,
  ContextMenuSeparator,
  ContextMenuService,
} from '@axe/application/ui/context-menu.service';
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
 * On a row too narrow for the tabs they are one button that says the scene and opens them, with the
 * wheel over it going from one to the next.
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

  /** Whether the row is too narrow for the tabs, which are then one button that opens them as a menu. */
  readonly narrow = input(false);

  /** Asks the toolbar to open the arrangement of the lineup it draws now, which only it knows how to. */
  readonly arrange = output<void>();

  /** Opens the scenes, and the toolbar's settings after them, under the button that stands for the tabs. */
  protected openScenesBelow(button: HTMLElement): void {
    const bounds = button.getBoundingClientRect();
    const now = this.scenes.scene();
    this.openMenu(
      { x: bounds.left, y: bounds.bottom },
      this.choices.map((choice) => ({
        name: `${choice === now ? '◉' : '○'} ${this.t(this.labelKeys[choice])}`,
        action: () => this.scenes.choose(choice),
      }))
    );
  }

  /** Turns to the scene before or after with the wheel over the button that stands for the tabs. */
  protected turn(event: WheelEvent): void {
    event.preventDefault();
    const at = this.choices.indexOf(this.scenes.scene()) + Math.sign(event.deltaY);
    const next = this.choices[at];
    if (next && next !== this.scenes.scene()) this.scenes.choose(next);
  }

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

  private openMenu(at: ContextMenuPoint, before: readonly ContextMenuAction[] = []): void {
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
    this.contextMenu.open(
      at,
      before.length > 0 ? [...before, ContextMenuSeparator, ...actions] : actions,
      this.t('app.fab.sceneMenu'),
      { forGuests: true }
    );
  }
}
