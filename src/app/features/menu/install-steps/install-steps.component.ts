import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TranslocoModule } from '@jsverse/transloco';

/** The steps that put the app on the first screen of an iPhone or an iPad, each with the mark to be looked for. */
const STEPS = [
  { id: 'share', icon: 'ios_share' },
  { id: 'add', icon: 'add_box' },
  { id: 'open', icon: 'add_to_home_screen' },
] as const;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'install-steps',
  templateUrl: './install-steps.component.html',
  imports: [TranslocoModule],
  host: { class: 'block' },
})
export class InstallStepsComponent {
  protected readonly steps = STEPS;
}
