import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { type ChatPickRow, filterPickRows, groupPickRows } from '@axe/features/chat/chat-input/chat-pick-list';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

let nextListId = 0;

/**
 * The popover a chat part opens to pick from: who speaks, with their faces and a box to filter them
 * by name, or whom a line goes to, several at once by the boxes before their names.
 *
 * The part it belongs to opens and places it, as it does its other popovers, so that only one stands
 * open at a time; this draws the rows, follows the keys and says which row was picked or ticked. What
 * that part puts inside it stands under the rows.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-pick-list',
  templateUrl: './chat-pick-list.component.html',
  host: { class: 'contents' },
  imports: [SafePipe, TranslocoModule],
})
export class ChatPickListComponent {
  private readonly injector = inject(Injector);

  /** The rows to pick from, in the order they are listed. */
  readonly rows = input.required<readonly ChatPickRow[]>();
  /** The row standing chosen now. */
  readonly chosen = input('');
  /** Whether the popover stands open, which is when its contents are drawn. */
  readonly open = input(false);
  /** Whether a box to filter the rows by name stands over them. */
  readonly filterable = input(false);
  /** What the list is called, for a screen reader. */
  readonly label = input('');
  /** The test id of the popover. */
  readonly testId = input('chat-pick-list');
  /** The row picked, by its id. */
  readonly picked = output<string>();
  /** The row whose box was pressed, by its id, to be added to the others chosen or taken off them. */
  readonly ticked = output<string>();

  /** The popover's own element, which the input shows and places over its button. */
  readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly search = viewChild<ElementRef<HTMLInputElement>>('search');
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  protected readonly listId = `chat-pick-list-${nextListId++}`;
  protected readonly query = signal('');
  /** The row the keys stand on, by its place among the rows the query leaves. */
  protected readonly active = signal(0);
  protected readonly shown = computed(() => filterPickRows(this.rows(), this.query()));
  protected readonly groups = computed(() => groupPickRows(this.shown()));
  protected readonly activeId = computed(() =>
    this.shown().length > 0 ? `${this.listId}-${Math.min(this.active(), this.shown().length - 1)}` : null
  );

  /** Whether more than one row may be chosen, by the boxes before their names. */
  protected readonly multiple = computed(() => this.rows().some((row) => row.ticked !== undefined));

  protected readonly rowClass =
    'text-ui-text rounded-ui-sm m-0 flex w-full min-w-0 cursor-pointer items-center gap-2 px-2 py-1 text-left text-[13px] data-[active]:bg-ui-hover aria-selected:font-bold';

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => this.begin());
    });
  }

  /** Starts each opening afresh: no filter, the keys on the row chosen, and the focus in the popover. */
  private begin(): void {
    this.query.set('');
    const rows = this.rows();
    const chosen = rows.findIndex((row) => row.id === this.chosen());
    const at = chosen < 0 ? rows.findIndex((row) => row.ticked) : chosen;
    this.active.set(Math.max(0, at));
    afterNextRender(
      () => {
        (this.search()?.nativeElement ?? this.list()?.nativeElement)?.focus();
        this.showActive();
      },
      { injector: this.injector }
    );
  }

  protected filter(query: string): void {
    this.query.set(query);
    this.active.set(0);
  }

  /** Moves the keys through the rows, picks the one they stand on with Enter, and ticks it with Space. */
  protected onKey(event: KeyboardEvent): void {
    const last = this.shown().length - 1;
    const moves: Record<string, () => number> = {
      ArrowDown: () => Math.min(last, this.active() + 1),
      ArrowUp: () => Math.max(0, this.active() - 1),
      Home: () => 0,
      End: () => last,
    };
    const move = moves[event.key];
    if (move && (event.key.startsWith('Arrow') || !this.search())) {
      event.preventDefault();
      this.active.set(Math.max(0, move()));
      this.showActive();
      return;
    }
    if (event.isComposing) return;
    const row = this.shown()[this.active()];
    if (event.key === ' ' && !this.search() && row?.ticked !== undefined) {
      event.preventDefault();
      this.ticked.emit(row.id);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (row) this.picked.emit(row.id);
    }
  }

  /** Whether a row stands chosen, for a screen reader: ticked, where it can be, or the one chosen. */
  protected isSelected(row: ChatPickRow): boolean {
    return row.ticked ?? row.id === this.chosen();
  }

  /** Ticks a row by its box, which picks nothing. */
  protected tick(row: ChatPickRow, event: Event): void {
    event.stopPropagation();
    this.ticked.emit(row.id);
  }

  protected pick(row: ChatPickRow): void {
    this.picked.emit(row.id);
  }

  /** The first letter of a name, drawn on its colour where a face has no picture. */
  protected initialOf(name: string): string {
    return [...name.trim()][0] ?? '';
  }

  private showActive(): void {
    const id = this.activeId();
    const element = id ? this.panel().nativeElement.ownerDocument.getElementById(id) : null;
    element?.scrollIntoView?.({ block: 'nearest' });
  }
}
