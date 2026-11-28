import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FirstStepsService } from '@axe/application/ui/first-steps.service';
import { FeatureGuideViewService, FirstStepView } from '@axe/features/feature-guide/feature-guide-view.service';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The first steps of this seat, at the head of the guide to the features: a handful of things to
 * do, in order, each with the place it is done from lit on the screen at a press.
 *
 * A step is marked as done by whoever took it. The whole list folds down to its heading, and is
 * put away for good from here; the button left in its place brings it back.
 */
@Component({
  selector: 'first-steps',
  templateUrl: './first-steps.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'block' },
})
export class FirstStepsComponent {
  protected readonly view = inject(FeatureGuideViewService);
  protected readonly steps = inject(FirstStepsService);

  protected readonly headingKey = computed(
    () => `feature.featureGuide.firstSteps.heading.${this.view.firstStepSeat()}`
  );

  /** How many of this seat's steps are marked as done. */
  protected readonly doneCount = computed(
    () => this.view.firstSteps().filter((step) => this.steps.isDone(step.key)).length
  );

  protected showPlace(step: FirstStepView): void {
    if (step.spot) this.view.showPlace({ text: step.title, spot: step.spot });
  }
}
