import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HandheldDeskService } from '@axe/application/handheld/handheld-desk.service';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Stands in the place of what is somebody's alone while it is read on a phone in their hand, with a way to have it on this
 * screen after all, and to keep it off again. Whoever lays it out draws what it stands for only where the desk keeps
 * nothing quiet (`HandheldDeskService.keepsQuiet`).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'in-hand-cover',
  templateUrl: './in-hand-cover.component.html',
  imports: [TranslocoModule],
  host: { class: 'block' },
})
export class InHandCoverComponent {
  protected readonly desk = inject(HandheldDeskService);
}
