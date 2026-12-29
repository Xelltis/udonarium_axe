import { ErrorHandler, Injectable } from '@angular/core';
import { noteFault } from '@axe/core/logging/fault-log';

/** Keeps for a report what Angular catches from the screen, a template or an effect, and tells of it as Angular does. */
@Injectable()
export class FaultKeepingErrorHandler extends ErrorHandler {
  override handleError(error: unknown): void {
    noteFault('error', '[Angular]', [error]);
    super.handleError(error);
  }
}
