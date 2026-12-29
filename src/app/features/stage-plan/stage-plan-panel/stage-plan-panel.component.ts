import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { StagePlanService } from '@axe/application/stage-plan/stage-plan.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { generateUuid } from '@axe/core/util/uuid';
import { STAGE_MODEL_STEPS, STAGE_MODELS, type StageModel } from '@axe/domain/stage-plan/stage-models';
import { MAX_STAGE_STEPS, newStageStep } from '@axe/domain/stage-plan/stage-step';
import { StageRunnerService } from '@axe/features/stage-plan/stage-runner.service';
import { StageStepEditorComponent } from '@axe/features/stage-plan/stage-step-editor/stage-step-editor.component';
import { STAGE_PLAIN, STAGE_SOLID } from '@axe/features/stage-plan/stage-styles';
import { TranslocoModule } from '@jsverse/transloco';

/** The plan of a session: written and begun by its game master, and read by everybody else as the steps to come. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'stage-plan-panel',
  templateUrl: './stage-plan-panel.component.html',
  imports: [FormsModule, StageStepEditorComponent, TranslocoModule],
  host: { class: 'flex h-full flex-col overflow-hidden' },
})
export class StagePlanPanelComponent {
  protected readonly stages = inject(StagePlanService);
  private readonly runner = inject(StageRunnerService);
  private readonly confirm = inject(ConfirmService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly solid = STAGE_SOLID;
  protected readonly plain = STAGE_PLAIN;
  protected readonly models = STAGE_MODELS;
  protected readonly most = MAX_STAGE_STEPS;
  /** The step just added, which stands open to be written. */
  protected readonly fresh = signal('');
  protected readonly wholeMinutes = computed(() => this.stages.steps().reduce((sum, { minutes }) => sum + minutes, 0));

  protected add(): void {
    this.fresh.set(this.stages.add(this.t('feature.stagePlan.newName', { number: this.stages.steps().length + 1 })));
  }

  protected layOut(model: StageModel): void {
    this.stages.write(
      STAGE_MODEL_STEPS[model].map(({ key, minutes, talks, votes }) =>
        newStageStep(generateUuid(), this.t(`feature.stagePlan.step.${key}`), minutes, {
          talks: talks === true,
          vote: votes ? { title: this.t('feature.stagePlan.whoDidIt'), choices: [], isSecret: true } : null,
        })
      )
    );
  }

  protected begin(): void {
    const [first] = this.stages.steps();
    if (first) void this.runner.begin(first);
  }

  protected async clear(): Promise<void> {
    const message = this.t('feature.stagePlan.clearConfirm');
    if (await this.confirm.ask({ message, okLabel: this.t('common.button.delete'), danger: true }))
      this.stages.write([]);
  }
}
