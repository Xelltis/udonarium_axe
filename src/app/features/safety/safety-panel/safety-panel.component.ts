import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '@axe/application/i18n/language.service';
import { SafetyService } from '@axe/application/safety/safety.service';
import { joinList } from '@axe/core/util/join-list';
import { LINE_TREATMENTS, type LineTreatment, MAX_LINE_WORDS } from '@axe/domain/safety/safety-line';
import { SIGNAL_LOOKS, TREATMENT_LOOKS } from '@axe/features/safety/safety-looks';
import { SafetyMarkComponent } from '@axe/features/safety/safety-mark/safety-mark.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * What the table agreed to leave out or pass over lightly, to be read and written by anyone who plays, and the switch
 * the game master has the signal by. What cannot be hidden of who gives a signal is said here as well.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'safety-panel',
  templateUrl: './safety-panel.component.html',
  imports: [FormsModule, SafetyMarkComponent, TranslocoModule],
  host: { class: 'flex h-full flex-col overflow-hidden' },
})
export class SafetyPanelComponent {
  protected readonly safety = inject(SafetyService);
  private readonly language = inject(LanguageService);
  protected readonly treatments = LINE_TREATMENTS;
  protected readonly looks = TREATMENT_LOOKS;
  protected readonly signalLook = SIGNAL_LOOKS.stop;
  protected readonly longest = MAX_LINE_WORDS;
  protected readonly words = signal('');

  protected readonly unaware = computed(() => joinList(this.safety.unawareSeats(), this.language.currentLang()));

  protected readonly limitsKey = computed(() =>
    this.safety.isUntraced() ? 'feature.safety.limitsHintServer' : 'feature.safety.limitsHint'
  );

  protected readonly groups = computed(() =>
    LINE_TREATMENTS.map((treatment) => ({
      treatment,
      lines: this.safety.lines().filter((line) => line.treated === treatment),
    }))
  );

  protected add(treatment: LineTreatment): void {
    if (this.safety.addLine(this.words(), treatment)) this.words.set('');
  }
}
