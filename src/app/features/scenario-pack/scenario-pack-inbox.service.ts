import { Injectable, signal } from '@angular/core';
import type { ScenarioPackDroppedEvent } from '@axe/core/event/domain-events';

/** The zip waiting for the panel of scenario parts to open it, taken out as the panel does. */
@Injectable({ providedIn: 'root' })
export class ScenarioPackInboxService {
  readonly dropped = signal<ScenarioPackDroppedEvent | null>(null);
}
