import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { RunOptions } from '@axe/domain/adventure/run-records';
import { TranslocoModule } from '@jsverse/transloco';

/** What an adventure either has or has not, in the order they are listed. */
export const RUN_SWITCHES = [
  'marchesTogether',
  'stopsAtNotice',
  'surprise',
  'strikesTheFallen',
  'keepsFloors',
  'ailments',
  'madness',
  'dreads',
  'beastsMet',
  'supplies',
  'dry',
  'featsBeyond',
] as const;
export type RunSwitch = (typeof RUN_SWITCHES)[number] | 'masterExplores';

/** What an adventure either has or has not, each a line to tick. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'run-switches',
  templateUrl: './run-switches.component.html',
  imports: [TranslocoModule],
  host: { class: 'flex flex-col gap-1' },
})
export class RunSwitchesComponent {
  readonly options = input.required<RunOptions>();
  readonly names = input<readonly RunSwitch[]>(RUN_SWITCHES);
  readonly disabled = input(false);

  /** What has been ticked or cleared. */
  readonly changed = output<Partial<RunOptions>>();

  protected change(name: RunSwitch, event: Event): void {
    this.changed.emit({ [name]: (event.target as HTMLInputElement).checked });
  }
}
