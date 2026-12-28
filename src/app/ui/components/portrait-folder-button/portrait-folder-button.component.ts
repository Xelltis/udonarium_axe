import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import type { PortraitShelf } from '@axe/domain/character/portrait-shelf';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The folder of portraits a speaker uses, by its name: a press lists the folders to turn to, and the
 * wheel over it turns to the one before or after. Drawn only where there is a folder to turn to; how it
 * is framed is left to whoever puts it.
 */
@Component({
  selector: 'portrait-folder-button',
  templateUrl: './portrait-folder-button.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.hidden]': 'folders().length < 1' },
  imports: [TranslocoModule],
})
export class PortraitFolderButtonComponent {
  private readonly contextMenu = inject(ContextMenuService);
  private readonly t = inject(TRANSLATE_FN);

  readonly shelf = input.required<PortraitShelf>();
  /** Whether this seat may turn to another folder. */
  readonly changeable = input(true);
  /** A folder turned to, by its name; empty for all of the portraits. */
  readonly picked = output<string>();

  protected readonly folders = computed(() => (this.shelf().folders.length > 0 ? ['', ...this.shelf().folders] : []));
  protected readonly name = computed(() => this.nameOf(this.shelf().folder));

  /** Lists the folders under the button, the one in use marked. */
  protected open(button: HTMLElement): void {
    const { left, bottom } = button.getBoundingClientRect();
    const { folder } = this.shelf();
    this.contextMenu.open(
      { x: left, y: bottom },
      this.folders().map((name) => ({
        name: `${name === folder ? '◉' : '○'} ${this.nameOf(name)}`,
        action: () => this.turnTo(name),
      })),
      this.t('ui.portraitPicker.folder')
    );
  }

  /** Turns to the folder after the one in use with the wheel down, and to the one before it with the wheel up. */
  protected wheel(event: WheelEvent): void {
    if (event.deltaY === 0 || !this.changeable()) return;
    event.preventDefault();
    const folders = this.folders();
    const next = folders[folders.indexOf(this.shelf().folder) + (event.deltaY > 0 ? 1 : -1)];
    if (next !== undefined) this.turnTo(next);
  }

  private turnTo(name: string): void {
    if (name !== this.shelf().folder) this.picked.emit(name);
  }

  private nameOf(name: string): string {
    return name || this.t('ui.portraitPicker.all');
  }
}
