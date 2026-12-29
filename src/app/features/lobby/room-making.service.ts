import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { ServerAuthService } from '@axe/application/lobby/server-auth.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { Network } from '@axe/core/network/network';
import { transportOf } from '@axe/core/network/transport';
import { RoomSettingComponent } from '@axe/features/lobby/room-setting/room-setting.component';

/** Making a room, from wherever it is offered: whether it may be, whether a login comes first, and the dialog for it. */
@Injectable({ providedIn: 'root' })
export class RoomMakingService {
  private readonly auth = inject(ServerAuthService);
  private readonly modal = inject(ModalService);

  /** Whether rooms are on a room server, followed from the config, which may load after the first panel is open. */
  private readonly isOnServer = signal(Network.instance.transport === 'server');

  /** Whether the reader would have to log in before making a room, as a room server has them. */
  readonly mustLogIn = computed(() => this.isOnServer() && !this.auth.isLoggedIn());

  /** Whether rooms can be made here at all: a room server without a login keeps none. */
  readonly canCreate = computed(() => !this.isOnServer() || this.auth.offersLogin() !== false);

  constructor() {
    inject(ObjectChangeService).loadConfig$.subscribe((event) => {
      this.isOnServer.set(transportOf(event.config as Record<string, unknown>) === 'server');
    }, inject(DestroyRef));
  }

  /**
   * Opens the dialog for making a room, or sends somebody who has to log in first to do so. Answers whether a room was
   * made, or null where it was the login that was asked for.
   */
  async create(): Promise<boolean | null> {
    if (this.mustLogIn()) {
      void this.auth.startLogin();
      return null;
    }
    return !!(await this.modal.open<boolean>(RoomSettingComponent, { width: 700, height: 400, left: 0, top: 400 }));
  }
}
