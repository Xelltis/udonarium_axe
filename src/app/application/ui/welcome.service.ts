import { Injectable, signal } from '@angular/core';

/**
 * Whether the connection panel is shown as the welcome: to a browser opening the app for the first
 * time, which names itself, takes a seat and chooses to go online there, and then either follows the
 * first steps of the guide to the features or starts at once. Once either is chosen, or the panel is
 * closed, it is the connection panel as ever.
 */
@Injectable({ providedIn: 'root' })
export class WelcomeService {
  private readonly held = signal(false);

  /** Whether the connection panel is shown as the welcome now. */
  readonly welcoming = this.held.asReadonly();

  /** Shows the connection panel as the welcome, from the next time it is drawn. */
  begin(): void {
    this.held.set(true);
  }

  /** Shows the connection panel as ever again. */
  end(): void {
    this.held.set(false);
  }
}
