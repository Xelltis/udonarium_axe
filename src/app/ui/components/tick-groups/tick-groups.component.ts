import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/** A kind the things of a list are of: what a row says it is of, and the name of its group. */
export interface TickKind {
  readonly key: string;
  readonly label: string;
}

/** One thing to tick in a list. */
export interface TickRow {
  readonly identifier: string;
  readonly kind: string;
  readonly name: string;
  readonly folder: string;
  readonly ticked: boolean;
  /** What is said beside the name, if anything, and whether it is a warning. */
  readonly note?: string;
  readonly warns?: boolean;
}

/** Some rows ticked, or taken off, at once. */
export interface RowsTicked {
  readonly identifiers: readonly string[];
  readonly on: boolean;
}

/** Things as a list to tick, by kind and by the folders they are filed in, each with a box for all of it. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'tick-groups',
  templateUrl: './tick-groups.component.html',
  host: { class: 'flex flex-col gap-2' },
})
export class TickGroupsComponent {
  /** The kinds in the order their groups are listed; one with no rows is left out. */
  readonly kinds = input.required<readonly TickKind[]>();
  readonly rows = input.required<readonly TickRow[]>();
  /** What a thing with no name is called. */
  readonly unnamed = input('');
  readonly tick = output<RowsTicked>();

  protected readonly groups = computed(() =>
    this.kinds().flatMap(({ key, label }) => {
      const rows = this.rows().filter((row) => row.kind === key);
      if (rows.length < 1) return [];
      const folders = [...new Set(rows.map(({ folder }) => folder))].sort((a, b) => a.localeCompare(b));
      return [
        {
          kind: key,
          label,
          rows,
          state: stateOf(rows),
          folders: folders.map((folder) => {
            const inside = rows.filter((row) => row.folder === folder);
            return { folder, rows: inside, state: stateOf(inside) };
          }),
        },
      ];
    })
  );

  protected tickAll(rows: readonly TickRow[], event: Event): void {
    this.tick.emit({
      identifiers: rows.map(({ identifier }) => identifier),
      on: (event.target as HTMLInputElement).checked,
    });
  }
}

function stateOf(rows: readonly TickRow[]): 'all' | 'some' | 'none' {
  const ticked = rows.filter((row) => row.ticked).length;
  return ticked === 0 ? 'none' : ticked === rows.length ? 'all' : 'some';
}
