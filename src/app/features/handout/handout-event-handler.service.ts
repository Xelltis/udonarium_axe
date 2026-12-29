import { effect, inject, Injectable, Injector, untracked } from '@angular/core';
import { HandoutService } from '@axe/application/handout/handout.service';
import { SealedHandoutsService } from '@axe/features/handout/sealed-handouts.service';

/**
 * Shows a role as it is handed to this reader, once its back is here as well: an envelope on their screen, shown once
 * for each time it is handed over. One put away unopened waits in the panel.
 */
@Injectable({ providedIn: 'root' })
export class HandoutEventHandlerService {
  private readonly injector = inject(Injector);
  private readonly shown = new Set<string>();
  private isUp = false;

  constructor() {
    const handouts = inject(HandoutService);
    const sealed = inject(SealedHandoutsService);
    effect(() => {
      const arrived = sealed.waiting().find((role) => !this.shown.has(`${role.identifier} ${role.dealtAt}`));
      if (!arrived || (arrived.hasBack && !handouts.keptOf(arrived))) return;
      untracked(() => void this.show(arrived.identifier, arrived.dealtAt));
    });
  }

  private async show(role: string, dealtAt: number): Promise<void> {
    if (this.isUp) return;
    this.isUp = true;
    this.shown.add(`${role} ${dealtAt}`);
    const sealed = this.injector.get(SealedHandoutsService);
    try {
      await sealed.show(role);
    } finally {
      this.isUp = false;
      sealed.lookAgain();
    }
  }
}
