import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SafetyService } from '@axe/application/safety/safety.service';
import { Z_SAFETY_CARD } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/** The word that somebody gave a signal, in the middle of every screen, saying nothing of who. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'safety-card',
  templateUrl: './safety-card.component.html',
  imports: [TranslocoModule],
})
export class SafetyCardComponent {
  protected readonly safety = inject(SafetyService);
  protected readonly zIndex = Z_SAFETY_CARD;
}
