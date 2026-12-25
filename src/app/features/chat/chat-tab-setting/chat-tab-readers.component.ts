import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatTabReadersService } from '@axe/application/chat/chat-tab-readers.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { hasChosenReaders } from '@axe/domain/chat/chat-tab-permission';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Who reads a chat tab, in its settings: whether the roles settle it or the game master picks the
 * seats one by one, and the seats to pick from, with those picked who have left and whom to hand their
 * place to. Drawn for the game master alone, over the permissions of the roles, which it takes the
 * place of while seats are picked.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-tab-readers',
  templateUrl: './chat-tab-readers.component.html',
  imports: [FormsModule, TranslocoModule],
  host: { class: 'mt-1 mb-0.5 flex flex-col gap-1.5' },
})
export class ChatTabReadersComponent {
  private readonly readers = inject(ChatTabReadersService);
  private readonly objectChange = inject(ObjectChangeService);

  /** The tab whose readers are chosen. */
  readonly tab = input.required<ChatTab>();

  private readonly chosen = computed(() => {
    this.objectChange.versionOf(this.tab().identifier)();
    return hasChosenReaders(this.tab());
  });

  /**
   * Whether the seats are picked one by one, as the settings the tab stands in keep it. Nothing changes
   * on the tab until the first seat is picked.
   */
  readonly picking = model(false);

  protected readonly seats = computed(() => this.readers.seats(this.tab()));
  protected readonly absent = computed(() => this.readers.absent(this.tab()));
  /** The seats a reader who left may hand their place to: those not picked already. */
  protected readonly takers = computed(() => this.seats().filter((seat) => !seat.chosen));

  /** What stands under the seats: who else reads the tab, as it stands now. */
  protected readonly note = computed(() => {
    this.objectChange.versionOf(this.tab().identifier)();
    if (this.chosen()) return 'feature.chat.tabSetting.readers.chosenNote';
    const open = this.tab().plCanView || this.tab().guestCanView;
    return open ? 'feature.chat.tabSetting.readers.noneYet' : 'feature.chat.tabSetting.readers.masterOnly';
  });

  /** Picks the seats one by one, or leaves it to the roles again. */
  protected pick(byOne: boolean): void {
    if (!byOne) this.readers.leaveToRoles(this.tab());
    this.picking.set(byOne);
  }

  protected toggle(userId: string): void {
    this.readers.toggle(this.tab(), userId);
  }

  protected handOver(goneUserId: string, userId: string): void {
    if (userId) this.readers.handOver(this.tab(), goneUserId, userId);
  }
}
