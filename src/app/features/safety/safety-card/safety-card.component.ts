import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SafetyService } from '@axe/application/safety/safety.service';
import { SIGNAL_LOOKS } from '@axe/features/safety/safety-looks';
import { SafetyMarkComponent } from '@axe/features/safety/safety-mark/safety-mark.component';
import { Z_SAFETY_CARD } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The word that somebody gave a signal, in the middle of every screen, in the colour of that signal and saying nothing
 * of who.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'safety-card',
  templateUrl: './safety-card.component.html',
  imports: [SafetyMarkComponent, TranslocoModule],
})
export class SafetyCardComponent {
  protected readonly safety = inject(SafetyService);
  protected readonly looks = SIGNAL_LOOKS;
  protected readonly zIndex = Z_SAFETY_CARD;
  /** The dark the word stands on, lit a little round it in its colour. */
  protected readonly ground =
    'radial-gradient(60% 60% at 50% 46%, var(--sign-soft), transparent 70%), rgba(0, 0, 0, 0.6)';
}
