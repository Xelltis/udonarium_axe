import { Injector, StaticProvider } from '@angular/core';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ModalService } from '@axe/application/ui/modal.service';

/**
 * An injector for the content of a window, made under the one the window is made in, through which
 * the content opens dialogs that go with the window as `ended` aborts: the dialogs it opens itself
 * (see `ModalService.heldUntil`), and the questions it asks, through a `ConfirmService` made anew for
 * the window. A service the content provides for itself that opens dialogs, as the table builder is,
 * opens them through the window's too. Anything else the content asks for is taken from the one it is
 * made under, past `providers`.
 */
export function injectorHoldingDialogs(
  parent: Injector,
  ended: AbortSignal,
  providers: readonly StaticProvider[] = []
): Injector {
  return Injector.create({
    providers: [
      { provide: ModalService, useFactory: () => parent.get(ModalService).heldUntil(ended), deps: [] },
      { provide: ConfirmService, useClass: ConfirmService, deps: [] },
      ...providers,
    ],
    parent,
  });
}
