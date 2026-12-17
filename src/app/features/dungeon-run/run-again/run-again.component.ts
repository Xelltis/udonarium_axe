import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AdventureBeginService } from '@axe/application/adventure/adventure-begin.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { anySeed } from '@axe/application/adventure/run-draft';
import { Logger } from '@axe/core/logging/logger';
import { readRunBegan } from '@axe/domain/adventure/run-began';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * What comes after an adventure that is over: the same dungeon again, another one for the same party, or the
 * way out, for whoever leads it. Anybody else is told who they wait for.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'run-again',
  templateUrl: './run-again.component.html',
  imports: [TranslocoModule],
})
export class RunAgainComponent {
  private readonly adventure = inject(AdventureRunService);
  private readonly begins = inject(AdventureBeginService);

  protected readonly leads = computed(() => this.adventure.barred() === null);
  /** Where it was begun, which is where it begins again. */
  protected readonly began = computed(() => readRunBegan(this.adventure.run()?.began));
  /** How the building of the next one gets on, in hundredths, or null while none is built. */
  protected readonly building = signal<number | null>(null);
  protected readonly hasFailed = signal(false);

  protected async again(isSame: boolean): Promise<void> {
    const run = this.adventure.run();
    if (!run || !this.leads() || this.building() !== null) return;
    this.building.set(0);
    this.hasFailed.set(false);
    try {
      const seed = isSame ? Number(run.seed) || 0 : anySeed();
      await this.begins.beginAgain(run, seed, (done) => this.building.set(Math.round(done * 100)));
    } catch (error) {
      Logger.warn('[Adventure] it could not be begun again', error);
      this.hasFailed.set(true);
    } finally {
      this.building.set(null);
    }
  }

  protected leave(): void {
    const run = this.adventure.run();
    if (run && this.leads() && this.building() === null) this.begins.end(run);
  }
}
