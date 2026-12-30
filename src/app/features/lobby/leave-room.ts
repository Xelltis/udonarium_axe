import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { dropInvitationFromAddress } from '@axe/application/lobby/invitation-address';
import { leavingLoss } from '@axe/application/lobby/leaving-loss';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { Network } from '@axe/core/network/network';
import { RoomArchiveEventHandlerService } from '@axe/features/room-archive/room-archive-event-handler.service';

/**
 * Leaves the room this page is in by loading the page afresh without the invitation its address may
 * still carry, which would otherwise take the reloaded page straight back in. The browser does not
 * ask whether to leave the page: a reader who said no there would stay in the room with the
 * invitation gone from the address.
 */
export function leaveRoomByReloading(win: Window = window): void {
  Network.letPageGo();
  dropInvitationFromAddress(win);
  win.location.reload();
}

/** Leaves the room the reader is in, once they have said they are sure when leaving would lose something. */
@Injectable({ providedIn: 'root' })
export class LeaveRoomService {
  private readonly confirm = inject(ConfirmService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly roomArchive = inject(RoomArchiveEventHandlerService);
  private leaving = false;

  /**
   * Asks first when leaving would lose something, or whatever it would where asked to `always`, as from a button
   * pressed by mistake; then keeps the room in this browser's automatic save and leaves. Resolves false when the
   * reader thought better of it, or for a press while already leaving.
   */
  async leave(win: Window = window, { always = false } = {}): Promise<boolean> {
    if (this.leaving) return false;
    const losses = leavingLoss();
    if (losses.length > 0 || always) {
      const sure = await this.confirm.ask({
        title: this.t('feature.lobby.leaveRoom.title'),
        message: (losses.length > 0 ? losses : ['nothing'])
          .map((loss) => this.t(`feature.lobby.leaveRoom.${loss}`))
          .join('\n'),
        okLabel: this.t('feature.lobby.lobby.leaveRoom'),
        danger: true,
      });
      if (!sure) return false;
    }
    this.leaving = true;
    await this.roomArchive.flush();
    leaveRoomByReloading(win);
    return true;
  }
}
