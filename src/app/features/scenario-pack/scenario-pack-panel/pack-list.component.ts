import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { PACK_KINDS, type PackKind } from '@axe/domain/scenario-pack/scenario-pack';
import { TranslocoModule } from '@jsverse/transloco';

/** One thing in a list of scenario parts. */
export interface PackListRow {
  readonly identifier: string;
  readonly kind: PackKind;
  readonly name: string;
  readonly folder: string;
  readonly ticked: boolean;
  /** What is said beside the name, if anything, and whether it is a warning. */
  readonly note?: string;
  readonly warns?: boolean;
}

/** Some rows ticked, or taken off, at once. */
export interface PackListTick {
  readonly identifiers: readonly string[];
  readonly on: boolean;
}

/** The parts of a scenario as a list to tick, by kind and by the folders they are filed in, each with a box for all of it. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'pack-list',
  templateUrl: './pack-list.component.html',
  imports: [TranslocoModule],
  host: { class: 'flex flex-col gap-2' },
})
export class PackListComponent {
  readonly rows = input.required<readonly PackListRow[]>();
  readonly tick = output<PackListTick>();

  protected readonly groups = computed(() =>
    PACK_KINDS.flatMap((kind) => {
      const rows = this.rows().filter((row) => row.kind === kind);
      if (rows.length < 1) return [];
      const folders = [...new Set(rows.map(({ folder }) => folder))].sort((a, b) => a.localeCompare(b));
      return [
        {
          kind,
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

  protected tickAll(rows: readonly PackListRow[], event: Event): void {
    this.tick.emit({
      identifiers: rows.map(({ identifier }) => identifier),
      on: (event.target as HTMLInputElement).checked,
    });
  }
}

function stateOf(rows: readonly PackListRow[]): 'all' | 'some' | 'none' {
  const ticked = rows.filter((row) => row.ticked).length;
  return ticked === 0 ? 'none' : ticked === rows.length ? 'all' : 'some';
}
