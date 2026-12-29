import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import type { ChatTab } from '@axe/domain/chat/chat-tab';
import { hasChosenReaders } from '@axe/domain/chat/chat-tab-permission';
import { ChatStreamPanelService } from '@axe/features/chat/chat-stream/chat-stream-panel.service';
import { WheelSteps } from '@axe/features/chat/chat-tab-strip/wheel-steps';
import { buildChatTabContextMenu } from '@axe/features/chat/chat-window/chat-tab-context-menu';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The chat tab lines are said in, as a field to choose it from, for a box with no width for a strip of them
 * (`ChatTabStripComponent`). It does what the strip does: the wheel goes from one tab to the next, a right-click
 * opens the menu of the tab, one kept to chosen readers has its mark, and what each has unread is told in the list.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-tab-field',
  templateUrl: './chat-tab-field.component.html',
  host: {
    class: 'relative flex min-w-0',
    '(wheel)': 'turnWheel($event)',
    '(contextmenu)': 'openMenu($event)',
  },
  imports: [FormsModule, TranslocoModule],
})
export class ChatTabFieldComponent {
  private readonly tabNames = inject(ChatTabNameService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly pointer = inject(PointerDeviceService);
  private readonly chatStream = inject(ChatStreamPanelService);
  private readonly t = inject(TRANSLATE_FN);

  readonly tabs = input.required<readonly ChatTab[]>();
  /** The tab chosen, by its identifier. */
  readonly selected = input.required<string>();
  /** The classes of the field, as those beside it are drawn. */
  readonly fieldClass = input('');
  /** A tab chosen, by its identifier. */
  readonly picked = output<string>();

  private readonly current = computed(() => this.tabs().find((tab) => tab.identifier === this.selected()) ?? null);

  /** Whether the tab is kept to readers chosen for it. */
  protected readonly isKept = computed(() => {
    const tab = this.current();
    if (!tab) return false;
    this.objectChange.versionOf(tab.identifier)();
    return hasChosenReaders(tab);
  });

  /** The tabs by their names, each with how many lines of it are unread. */
  protected readonly choices = computed(() =>
    this.tabs().map((tab) => {
      this.objectChange.versionOf(tab.identifier)();
      const name = this.tabNames.nameOf(tab);
      return { identifier: tab.identifier, name: tab.hasUnread ? `${name} (${tab.unreadLength})` : name };
    })
  );

  private readonly wheel = new WheelSteps();

  /** Goes to the tab beside the one chosen, and no further than either end. */
  protected turnWheel(event: WheelEvent): void {
    const step = this.wheel.step(event);
    if (step === null) return;
    event.preventDefault();
    const tabs = this.tabs();
    const at = tabs.findIndex((tab) => tab.identifier === this.selected());
    const next = step === 0 || at < 0 ? undefined : tabs[at + step];
    if (next) this.picked.emit(next.identifier);
  }

  protected openMenu(event: Event): void {
    const tab = this.current();
    if (!tab) return;
    event.preventDefault();
    event.stopPropagation();
    const name = this.tabNames.nameOf(tab);
    this.contextMenu.open(
      this.pointer.pointers[0],
      buildChatTabContextMenu(
        name,
        this.chatStream.isOpen(tab),
        { onToggleStream: () => this.chatStream.toggle(tab) },
        this.t
      ),
      name
    );
  }
}
