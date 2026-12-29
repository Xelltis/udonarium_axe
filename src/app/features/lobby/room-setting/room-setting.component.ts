import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ServerAuthService } from '@axe/application/lobby/server-auth.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { Network } from '@axe/core/network/network';
import { PeerContext } from '@axe/core/network/peer-context';
import { ServerRoomApiError } from '@axe/core/network/server/server-room-api';
import { saveIdentity } from '@axe/core/storage/identity-storage';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { carriesWithheldInto } from '@axe/domain/peer/withheld-table';
import { LeaveRoomService } from '@axe/features/lobby/leave-room';
import { NetworkReachService } from '@axe/features/lobby/network-reach.service';
import { OperatorContactComponent } from '@axe/features/lobby/operator-contact/operator-contact.component';
import { WithheldEntryService } from '@axe/features/lobby/withheld-entry';
import { TranslocoModule } from '@jsverse/transloco';

/** The words for a room the server would not make, by the reason it gave; any other names the reason. */
const CREATE_ERROR_KEYS: Readonly<Record<string, string>> = {
  'login-required': 'feature.lobby.roomSetting.loginRequired',
  paused: 'feature.lobby.roomSetting.paused',
  banned: 'feature.lobby.roomSetting.banned',
  'kept-rooms-full': 'feature.keptRoom.full',
};

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'room-setting',
  templateUrl: './room-setting.component.html',
  host: { class: 'block' },
  imports: [FormsModule, OperatorContactComponent, TranslocoModule],
})
export class RoomSettingComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly leaveRoomService = inject(LeaveRoomService);
  private readonly panelService = inject(PanelService);
  private readonly modalService = inject(ModalService);
  private readonly reach = inject(NetworkReachService);
  private readonly withheldEntry = inject(WithheldEntryService);
  private readonly auth = inject(ServerAuthService);

  /** What the table was laid out for names the room, until its maker says otherwise. */
  readonly roomName = signal<string>(
    Config.instance.yokiLink?.room || this.t('feature.lobby.roomSetting.defaultRoomName')
  );
  readonly password = signal<string>('');
  /** How many days a room made for play over days is kept for; null where the server keeps none so. */
  protected readonly keptDays = this.auth.keptDays;
  protected readonly isKept = signal(false);
  readonly roomNameTooLong = computed(() => this.roomName().length > 255);
  /** Why the room server would not create the room, shown in the dialog; empty until it refuses. */
  readonly createError = signal('');
  /** The operator's contact a refusal for a ban or a stop came with; null for none. */
  readonly createContact = signal<string | null>(null);
  readonly isCreating = signal(false);
  /**
   * Whether a SkyWay room cannot be made yet, the connection it would be opened through not being
   * open: a room opened then fails on its token and is gone with nothing said.
   */
  protected readonly waitingForConnection = computed(() => {
    this.objectChange.networkVersion();
    return Network.instance.transport !== 'server' && !Network.instance.isOpen;
  });
  /** Whether that wait is over without a connection, every try to connect having failed, which only a reload mends. */
  protected readonly unreachable = computed(() => this.waitingForConnection() && this.reach.unreachable());

  /**
   * Whether this seat is in a room it would have to leave before making one: among peers, joined
   * with anyone else, the peers listed being the others; on a room server, in any room, since
   * going straight into the new one would carry this table into it.
   */
  readonly isConnected = computed(() => {
    this.objectChange.networkVersion();
    return Network.instance.transport === 'server'
      ? Network.instance.peerContext.isRoom
      : Network.instance.peerIds.length > 0;
  });
  /** Whether rooms are kept by a room server, which outlasts the last one to leave for a while. */
  protected readonly onRoomServer = Network.instance.transport === 'server';

  /**
   * This browser's own cursor, which carries the reader's role and the password kept for
   * reconnecting.
   */
  get myPeer(): PeerCursor {
    return PeerCursor.myCursor;
  }

  constructor() {
    queueMicrotask(
      () => (this.modalService.title = this.panelService.title = this.t('feature.lobby.roomSetting.title'))
    );
  }

  /**
   * Opens a new room under the name and password typed in, and closes the dialog.
   *
   * Whoever creates a room becomes its game master, a guest as well as a player. The room and the role are written down in
   * this browser so it can find its way back after a reload. A table holding parts only in the
   * shape a room server withholds goes into the new room only once the reader says to.
   */
  createRoom() {
    if (Network.instance.transport !== 'server' && !Network.instance.isOpen) return;
    if (!carriesWithheldInto(null)) {
      this.openNewRoom();
      return;
    }
    void this.withheldEntry.mayEnter(null).then((sure) => {
      if (sure && !this.isConnected() && (Network.instance.transport === 'server' || Network.instance.isOpen))
        this.openNewRoom();
    });
  }

  private openNewRoom(): void {
    if (Network.instance.transport === 'server') {
      void this.createServerRoom();
      return;
    }
    const userId = Network.instance.peerContext ? Network.instance.peerContext.userId : PeerContext.generateUserId();
    const roomId = PeerContext.generateId('***');
    Network.instance.open(userId, roomId, this.roomName(), this.password());
    PeerCursor.myCursor.peerId = Network.instance.peerId;
    if (PeerCursor.myCursor.role !== PeerRole.GameMaster) PeerCursor.myCursor.role = PeerRole.GameMaster;
    this.myPeer.reConnectPass = this.password();
    saveIdentity({
      userId,
      roomId,
      roomName: this.roomName(),
      role: PeerCursor.myCursor.role,
      reConnectPass: this.password(),
    });
    this.modalService.resolve(true);
  }

  /**
   * Creates the room on the room server, which gives it its key and id and makes its creator the
   * game master, then opens it as the SkyWay one is opened. A refusal, such as too many rooms
   * created at once, leaves the dialog open and says why.
   */
  private async createServerRoom(): Promise<void> {
    // A room this seat came into while the form was open would go along into the new one.
    if (this.isCreating() || Network.instance.peerContext.isRoom) return;
    this.isCreating.set(true);
    this.createError.set('');
    this.createContact.set(null);
    try {
      const { roomKey, roomId } = await Network.instance.createRoom(
        this.roomName(),
        this.password(),
        this.isKept() && this.keptDays() !== null
      );
      // Come into a room meanwhile, the seat stays there, the new room keeping for another time.
      if (Network.instance.peerContext.isRoom) return;
      const userId = Network.instance.peerContext ? Network.instance.peerContext.userId : PeerContext.generateUserId();
      Network.instance.open(userId, roomId, this.roomName(), this.password(), roomKey);
      PeerCursor.myCursor.peerId = Network.instance.peerId;
      this.myPeer.reConnectPass = this.password();
      saveIdentity({
        userId,
        roomId,
        roomName: this.roomName(),
        role: PeerCursor.myCursor.role,
        reConnectPass: this.password(),
        roomKey,
      });
      this.modalService.resolve(true);
    } catch (e) {
      const reason = e instanceof ServerRoomApiError ? e.code : String(e);
      const key = CREATE_ERROR_KEYS[reason];
      this.createError.set(key ? this.t(key) : this.t('feature.lobby.roomSetting.createFailed', { reason }));
      this.createContact.set(e instanceof ServerRoomApiError ? e.contact : null);
    } finally {
      this.isCreating.set(false);
    }
  }

  /**
   * Leaves this room for the lobby, by loading the page afresh without its invitation, once the
   * reader has said they are sure when leaving would lose something.
   */
  protected leaveRoom(): void {
    void this.leaveRoomService.leave();
  }
}
