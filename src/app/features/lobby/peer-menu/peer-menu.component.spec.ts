import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ExpelService } from '@axe/application/lobby/expel.service';
import { PeerLinkRow, PeerLinkService, SyncProgress } from '@axe/application/lobby/peer-link.service';
import { ServerAuthService } from '@axe/application/lobby/server-auth.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ClipboardService } from '@axe/application/ui/clipboard.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { FirstStepsService } from '@axe/application/ui/first-steps.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { WelcomeService } from '@axe/application/ui/welcome.service';
import { loadConfig$ } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { setNetworkIsolated } from '@axe/core/network/network-isolation';
import { localDispatch } from '@axe/core/network/network-messaging';
import { pageActivity } from '@axe/core/network/server/page-activity';
import { PROTOCOL_VERSION } from '@axe/core/network/server/server-protocol';
import { AssetHttpStore } from '@axe/core/storage/asset-http-store';
import { hasChosenIconByHand, noteIconChosenByHand } from '@axe/core/storage/icon-chosen-by-hand';
import { loadIdentity, saveIdentity } from '@axe/core/storage/identity-storage';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectSynchronizer } from '@axe/core/sync/object-synchronizer';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { IdleSeatService } from '@axe/features/lobby/idle-seat.service';
import { LeaveRoomService } from '@axe/features/lobby/leave-room';
import { PeerMenuComponent } from '@axe/features/lobby/peer-menu/peer-menu.component';
import { RoomDeletionService } from '@axe/features/lobby/room-deletion.service';
import { RoomMakingService } from '@axe/features/lobby/room-making.service';
import { ServerWatchService } from '@axe/features/lobby/server-watch.service';
import { ReportDialogComponent } from '@axe/features/moderation/report-dialog/report-dialog.component';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { expectPanelDragRecovery, PanelDragTestHostComponent } from '@axe/testing/panel-drag-recovery';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PeerMenuComponent', () => {
  let component: PeerMenuComponent;
  let fixture: ComponentFixture<PeerMenuComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [PeerMenuComponent, PanelDragTestHostComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(PeerMenuComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    PeerCursor.forget();
  });

  /** Unfolds one of the parts of the panel folded away, by the button at its head. */
  function unfold(part: 'trouble' | 'settings' | 'invite-settings' | 'edit-self'): void {
    const head = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      `[data-testid="peer-menu-${part}"]`
    )!;
    if (head.getAttribute('aria-expanded') !== 'true') head.click();
    fixture.detectChanges();
  }

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('asks for no change detector', () => {
    expect('changeDetector' in component).toBe(false);
  });

  it('holds the time in a signal', () => {
    expect(typeof component.myTime).toBe('function');
  });

  it('lets the panel take the pointer again once the drag ends', async () => {
    await expectPanelDragRecovery(PeerMenuComponent, {
      beforeOpen: () => {
        PeerCursor.createMyCursor();
      },
    });
  });

  it('offers a reconnect among peers once anybody else is connected, the peers listed being the others', () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue(null);
    const peers = vi.spyOn(Network.instance, 'peerIds', 'get').mockReturnValue(['peer-a']);
    expect(component.shouldShowReconnectButton).toBe(true);

    peers.mockReturnValue([]);
    expect(component.shouldShowReconnectButton).toBe(false);
    vi.restoreAllMocks();
  });

  it('leaves the private connection controls out', () => {
    PeerCursor.createMyCursor();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).not.toContain('プライベート接続');
  });

  describe('as the welcome to a browser opening the app for the first time', () => {
    let welcome: WelcomeService;

    beforeEach(() => {
      PeerCursor.createMyCursor();
      welcome = TestBed.inject(WelcomeService);
    });

    afterEach(() => welcome.end());

    async function drawn(): Promise<HTMLElement> {
      fixture.detectChanges();
      await fixture.whenStable();
      return fixture.nativeElement as HTMLElement;
    }

    function folded(root: HTMLElement): boolean {
      return root.querySelector('[data-testid="online-settings"]')!.closest('.contents')!.classList.contains('hidden!');
    }

    it('greets, folds the settings of the connection and the lobby under its details, and offers the first steps or starting at once', async () => {
      welcome.begin();
      const root = await drawn();

      expect(root.querySelector('[data-testid="welcome-head"]')).toBeTruthy();
      expect(root.querySelector('[data-testid="welcome-first-steps"]')).toBeTruthy();
      expect(root.querySelector('[data-testid="welcome-start"]')).toBeTruthy();
      expect(root.querySelector('[data-testid="connection-mode-offline"]')).toBeTruthy();
      expect(folded(root)).toBe(true);

      root.querySelector<HTMLButtonElement>('[data-testid="welcome-details"]')!.click();
      await drawn();

      expect(root.querySelector('[data-testid="welcome-details"]')!.getAttribute('aria-expanded')).toBe('true');
      expect(folded(root)).toBe(false);
    });

    it('is titled as the welcome, and as the connection panel once it is not', async () => {
      const panel = TestBed.inject(PanelService);
      welcome.begin();
      await drawn();
      await Promise.resolve();
      expect(panel.title).toBe('ようこそ');

      welcome.end();
      await drawn();
      await Promise.resolve();
      expect(panel.title).toBe('接続');
    });

    it('brings the first steps back unfolded, and puts the welcome away for what follows it, the guide at them', async () => {
      const shown = vi.spyOn(TestBed.inject(FirstStepsService), 'show');
      const following = vi.spyOn(TestBed.inject(RoomPanelService), 'afterWelcome').mockImplementation(() => undefined);
      const closed = vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
      welcome.begin();
      const root = await drawn();

      root.querySelector<HTMLButtonElement>('[data-testid="welcome-first-steps"]')!.click();

      expect(shown).toHaveBeenCalledOnce();
      expect(following).toHaveBeenCalledWith(true);
      expect(closed).toHaveBeenCalledOnce();
      expect(welcome.welcoming()).toBe(false);
    });

    it('puts the welcome away for what follows it to start at once, the first steps left as they are', async () => {
      const shown = vi.spyOn(TestBed.inject(FirstStepsService), 'show');
      const following = vi.spyOn(TestBed.inject(RoomPanelService), 'afterWelcome').mockImplementation(() => undefined);
      const closed = vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
      welcome.begin();
      const root = await drawn();

      root.querySelector<HTMLButtonElement>('[data-testid="welcome-start"]')!.click();

      expect(shown).not.toHaveBeenCalled();
      expect(following).toHaveBeenCalledWith(false);
      expect(closed).toHaveBeenCalledOnce();
      expect(welcome.welcoming()).toBe(false);
    });

    it('ends the welcome as the panel is closed by its own button', async () => {
      welcome.begin();
      await drawn();

      fixture.destroy();

      expect(welcome.welcoming()).toBe(false);
    });

    it('shows none of it to a browser welcomed before', async () => {
      const root = await drawn();

      expect(root.querySelector('[data-testid="welcome-head"]')).toBeNull();
      expect(root.querySelector('[data-testid="welcome-details"]')).toBeNull();
      expect(root.querySelector('[data-testid="welcome-actions"]')).toBeNull();
      expect(root.querySelector('[data-testid="peer-menu-doors"]')).toBeTruthy();
    });
  });

  describe('promoting yourself', () => {
    beforeEach(() => {
      PeerCursor.createMyCursor();
    });

    function addGameMasterPeer(): void {
      const gm = new PeerCursor();
      gm.role = PeerRole.GameMaster;
      gm.initialize();
    }

    it('will not make you the game master while there is one', () => {
      addGameMasterPeer();
      PeerCursor.myCursor.role = PeerRole.Player;
      expect(component.isRoleSelfAssignable(PeerRole.GameMaster)).toBe(false);
    });

    it('will while there is none, so the room can recover', () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      expect(component.isRoleSelfAssignable(PeerRole.GameMaster)).toBe(true);
    });

    it('lets anybody take the player or guest role', () => {
      PeerCursor.myCursor.role = PeerRole.Guest;
      expect(component.isRoleSelfAssignable(PeerRole.Player)).toBe(true);
      expect(component.isRoleSelfAssignable(PeerRole.Guest)).toBe(true);
    });

    it('lets the game master keep it', () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      expect(component.isRoleSelfAssignable(PeerRole.GameMaster)).toBe(true);
    });

    it('refuses the promotion outright while somebody holds it', () => {
      addGameMasterPeer();
      PeerCursor.myCursor.role = PeerRole.Player;
      component.setMyRole(PeerRole.GameMaster);
      expect(PeerCursor.myCursor.role).toBe(PeerRole.Player);
    });
  });

  describe('a role taken outside a room', () => {
    beforeEach(() => {
      PeerCursor.createMyCursor();
    });

    afterEach(() => {
      sessionStorage.clear();
      PeerCursor.myCursor = null!;
    });

    it('writes down only the role, keeping the tab’s user id and the room it was last in', () => {
      saveIdentity({
        userId: 'tab-user',
        roomId: 'room-1',
        roomName: '卓',
        role: PeerRole.GameMaster,
        reConnectPass: '',
        roomKey: '',
      });
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        userId: '',
        roomId: '',
        roomName: '',
        isRoom: false,
      } as never);
      PeerCursor.myCursor.role = PeerRole.GameMaster;

      component.setMyRole(PeerRole.Player);

      expect(loadIdentity()).toEqual(
        expect.objectContaining({ userId: 'tab-user', roomId: 'room-1', role: PeerRole.Player })
      );
    });

    it('forgets the room it was last in when a game master’s role is taken where the seat was not one', () => {
      saveIdentity({
        userId: 'tab-user',
        roomId: 'room-1',
        roomName: '卓',
        role: PeerRole.Player,
        reConnectPass: '',
        roomKey: 'key',
      });
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        userId: '',
        roomId: '',
        roomName: '',
        isRoom: false,
      } as never);
      PeerCursor.myCursor.role = PeerRole.Player;

      component.setMyRole(PeerRole.GameMaster);

      expect(loadIdentity()).toEqual(
        expect.objectContaining({ userId: 'tab-user', roomId: '', roomKey: '', role: PeerRole.GameMaster })
      );
    });

    it('writes no role down while a replay’s board is on the table, cut off from the room', () => {
      saveIdentity({
        userId: 'tab-user',
        roomId: 'room-1',
        roomName: '卓',
        role: PeerRole.Player,
        reConnectPass: '',
        roomKey: '',
      });
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        userId: 'tab-user',
        roomId: 'room-1',
        roomName: '卓',
        isRoom: true,
      } as never);
      PeerCursor.myCursor.role = PeerRole.Player;

      setNetworkIsolated(true);
      try {
        component.setMyRole(PeerRole.Guest);
      } finally {
        setNetworkIsolated(false);
      }

      expect(loadIdentity()).toEqual(expect.objectContaining({ role: PeerRole.Player, roomRole: PeerRole.Player }));
    });

    it('keeps the room it was last in when a game master’s role is taken back by the seat that held it there', () => {
      saveIdentity({
        userId: 'tab-user',
        roomId: 'room-1',
        roomName: '卓',
        role: PeerRole.GameMaster,
        reConnectPass: '',
        roomKey: 'key',
      });
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        userId: '',
        roomId: '',
        roomName: '',
        isRoom: false,
      } as never);
      PeerCursor.myCursor.role = PeerRole.GameMaster;

      component.setMyRole(PeerRole.Player);
      component.setMyRole(PeerRole.GameMaster);

      expect(loadIdentity()).toEqual(
        expect.objectContaining({ roomId: 'room-1', roomKey: 'key', role: PeerRole.GameMaster })
      );
    });
  });

  describe('roles on a room server', () => {
    let other: PeerCursor;

    beforeEach(() => {
      vi.spyOn(Network.instance, 'transport', 'get').mockReturnValue('server');
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      other = new PeerCursor();
      other.peerId = 'other-peer';
      other.role = PeerRole.Player;
      other.initialize();
      fixture = TestBed.createComponent(PeerMenuComponent);
      component = fixture.componentInstance;
    });

    afterEach(() => {
      other.destroy();
      vi.restoreAllMocks();
    });

    it('offers any seat in the room to report it to the operator, and opens the report for the room', () => {
      PeerCursor.myCursor.role = PeerRole.Guest;
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        peerId: 'my-seat',
        isRoom: true,
        roomId: 'Ab3',
        roomName: '卓',
        password: '',
        hasPassword: false,
      } as never);
      vi.spyOn(AssetHttpStore.instance, 'isEnabled', 'get').mockReturnValue(true);
      const opened = vi.spyOn(TestBed.inject(ModalService), 'open').mockResolvedValue(null);
      fixture.detectChanges();
      unfold('trouble');

      const report = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
        '[data-testid="peer-menu-report-room"]'
      );
      report!.click();

      expect(opened).toHaveBeenCalledWith(ReportDialogComponent, { target: 'room', name: '卓' });
    });

    it('offers a guest the login, which one who came in by a link never sees in the lobby, until logged in', () => {
      PeerCursor.myCursor.role = PeerRole.Guest;
      const auth = TestBed.inject(ServerAuthService);
      vi.spyOn(auth, 'isConfigured', 'get').mockReturnValue(true);
      vi.spyOn(auth, 'offersLogin').mockReturnValue(true);
      const login = () =>
        (fixture.nativeElement as HTMLElement).querySelector(
          '[data-testid="peer-menu-login"] [data-testid="server-account-login"]'
        );
      fixture = TestBed.createComponent(PeerMenuComponent);
      fixture.detectChanges();
      expect(login()).not.toBeNull();

      vi.spyOn(auth, 'account').mockReturnValue({ userId: 'acct_1', name: 'Kai', avatarUrl: null });
      fixture = TestBed.createComponent(PeerMenuComponent);
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="peer-menu-login"]')).toBeNull();
    });

    it('notes an icon chosen while logged in as chosen by hand, for the avatar to stay off it at login', async () => {
      localStorage.removeItem(STORAGE_KEYS.iconChosenByHand);
      vi.spyOn(TestBed.inject(ServerAuthService), 'account').mockReturnValue({
        userId: 'acct_1',
        name: 'Kai',
        avatarUrl: null,
      });
      vi.spyOn(TestBed.inject(ModalService), 'open').mockResolvedValue('chosen-icon');
      try {
        component.changeIcon();
        await Promise.resolve();
        await Promise.resolve();

        expect(PeerCursor.myCursor.imageIdentifier).toBe('chosen-icon');
        expect(hasChosenIconByHand('acct_1')).toBe(true);
      } finally {
        localStorage.removeItem(STORAGE_KEYS.iconChosenByHand);
      }
    });

    it('offers the reader their own avatar to choose, and forgets the icon was chosen by hand once it is', async () => {
      const avatar = 'https://cdn.discordapp.com/avatars/1/a.png';
      noteIconChosenByHand('acct_1');
      vi.spyOn(TestBed.inject(ServerAuthService), 'account').mockReturnValue({
        userId: 'acct_1',
        name: 'Kai',
        avatarUrl: avatar,
      });
      const opened = vi.spyOn(TestBed.inject(ModalService), 'open').mockResolvedValue(avatar);
      try {
        component.changeIcon();
        await Promise.resolve();
        await Promise.resolve();

        expect(opened).toHaveBeenCalledWith(expect.anything(), { ownAvatar: avatar });
        expect(PeerCursor.myCursor.imageIdentifier).toBe(avatar);
        expect(hasChosenIconByHand('acct_1')).toBe(false);
      } finally {
        localStorage.removeItem(STORAGE_KEYS.iconChosenByHand);
      }
    });

    it('offers the lobby, where the reader logs in or leaves, however many are in the room', () => {
      vi.spyOn(Network.instance, 'peerIds', 'get').mockReturnValue(['peer-a', 'peer-b', 'peer-c']);
      const lobby = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="peer-menu-show-lobby"]');
      fixture.detectChanges();
      expect(lobby()).not.toBeNull();

      vi.spyOn(Network.instance, 'transport', 'get').mockReturnValue('skyway');
      fixture = TestBed.createComponent(PeerMenuComponent);
      fixture.detectChanges();
      expect(lobby()).not.toBeNull();
    });

    it('puts the ways into a room before everything else while the reader is in none, and after everybody once in one', async () => {
      const root = fixture.nativeElement as HTMLElement;
      const comesFirst = (one: string, other: string) =>
        !!(
          root
            .querySelector(`[data-testid="${one}"]`)!
            .compareDocumentPosition(root.querySelector(`[data-testid="${other}"]`)!) & Node.DOCUMENT_POSITION_FOLLOWING
        );
      const context = Network.instance.peerContext;
      const isRoom = vi.spyOn(context, 'isRoom', 'get').mockReturnValue(false);
      fixture.detectChanges();
      expect(comesFirst('peer-menu-create-room', 'peer-menu-profile')).toBe(true);
      expect(comesFirst('peer-menu-show-lobby', 'peer-menu-settings')).toBe(true);

      isRoom.mockReturnValue(true);
      component.myTime.update((time) => time + 1000);
      await fixture.whenStable();
      unfold('settings');
      expect(root.querySelector('[data-testid="peer-menu-create-room"]')).toBeNull();
      expect(comesFirst('peer-menu-peers', 'peer-menu-show-lobby')).toBe(true);
    });

    it('makes a room from the panel, once the reader has logged in where they have to', () => {
      const making = TestBed.inject(RoomMakingService);
      const create = vi.spyOn(making, 'create').mockResolvedValue(true);
      loadConfig$.emit({ config: { transport: 'server' } });
      fixture.detectChanges();
      const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
        '[data-testid="peer-menu-create-room"]'
      )!;
      expect(button.textContent).toContain('ログインして部屋を作る');

      button.click();

      expect(create).toHaveBeenCalledOnce();
    });

    it('tells the time only beside the times the others answered at, and never one that is not now', async () => {
      const clock = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="peer-menu-clock"]');
      fixture.detectChanges();
      unfold('settings');
      expect(clock()).toBeNull();
      expect(Date.now() - component.myTime()).toBeLessThan(60_000);

      component.dispDetailFlag.set(true);
      await fixture.whenStable();
      expect(clock()?.textContent).toMatch(/今の時刻：\d\d:\d\d:\d\d/);
    });

    it('lets the lobby be opened before the connection is, as the lobby says it is not reached yet', () => {
      vi.spyOn(Network.instance, 'isOpen', 'get').mockReturnValue(false);
      fixture.detectChanges();

      const lobby = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
        '[data-testid="peer-menu-show-lobby"]'
      );
      expect(lobby?.disabled).toBe(false);
    });

    it('offers a fresh sync from the server, and a reconnect, to a seat alone in the room', () => {
      vi.spyOn(Network.instance, 'peerIds', 'get').mockReturnValue([]);
      vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
      vi.spyOn(ObjectSynchronizer.instance, 'requestFullSync').mockReturnValue(1);
      const said = vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null);

      expect(component.canRequestFullSync).toBe(true);
      expect(component.shouldShowReconnectButton).toBe(true);
      component.requestFullSync();

      expect(said).toHaveBeenCalledWith(
        'room',
        encodeI18nMessage('feature.lobby.peerMenu.fullSyncRequestedFromServer')
      );
    });

    it('says how many peers in the room a fresh sync could not ask, where there is no room server', () => {
      vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue(null);
      vi.spyOn(ObjectSynchronizer.instance, 'requestFullSync').mockReturnValue(1);
      const unreachable = vi.spyOn(Network.instance, 'unreachablePeerIds', 'get').mockReturnValue(['peer-b', 'peer-c']);
      const said = vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null);

      component.requestFullSync();
      unreachable.mockReturnValue([]);
      component.requestFullSync();

      expect(said.mock.calls).toEqual([
        ['room', encodeI18nMessage('feature.lobby.peerMenu.fullSyncRequestedPartly', { count: 1, unreachable: 2 })],
        ['room', encodeI18nMessage('feature.lobby.peerMenu.fullSyncRequested', { count: 1 })],
      ]);
    });

    it('shows your own role as the server gave it, with nothing to press, to a seat not logged in', () => {
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;

      expect(root.querySelector('[data-testid="peer-menu-server-role"]')?.textContent).toContain('GM');
      expect(root.querySelector('[data-testid="peer-menu-watch"]')).toBeNull();
    });

    it('lets a seat logged in step out to watch and come back to the role the room gives it', () => {
      const watching = TestBed.inject(ServerWatchService);
      vi.spyOn(watching, 'roleToChoose').mockReturnValue('gm');
      const watch = vi.spyOn(watching, 'watch').mockImplementation(() => undefined);
      const comeBack = vi.spyOn(watching, 'comeBack').mockImplementation(() => undefined);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const back = root.querySelector<HTMLButtonElement>('[data-testid="peer-menu-kept-role"]')!;
      const watchButton = root.querySelector<HTMLButtonElement>('[data-testid="peer-menu-watch"]')!;

      expect(root.querySelector('[data-testid="peer-menu-server-role"]')).toBeNull();
      expect(back.textContent).toContain('GM');
      expect(back.getAttribute('aria-pressed')).toBe('true');
      expect(watchButton.getAttribute('aria-pressed')).toBe('false');
      watchButton.click();
      back.click();

      expect(watch).toHaveBeenCalled();
      expect(comeBack).toHaveBeenCalled();
    });

    it('asks the server for an invitation in the role chosen, and puts it in the link', async () => {
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        peerId: 'my-seat',
        isRoom: true,
        roomId: 'Ab3',
        roomName: '月夜の卓',
        password: '',
        hasPassword: false,
      } as never);
      const requestInvite = vi.spyOn(Network.instance, 'requestInvite').mockImplementation(async (role) => ({
        type: 'invite',
        role,
        invite: `signed-${role}`,
        expiresAt: Date.now() + 1e9,
      }));
      fixture = TestBed.createComponent(PeerMenuComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      await vi.waitFor(() => expect(requestInvite).toHaveBeenCalledWith(PeerRole.Player));
      unfold('invite-settings');
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>(`[data-testid="peer-menu-invite-role-${PeerRole.GameMaster}"]`)!
        .click();
      fixture.detectChanges();

      await vi.waitFor(() => expect(requestInvite).toHaveBeenCalledWith(PeerRole.GameMaster));
      await vi.waitFor(() => expect(component['inviteLink']()).toContain('i=signed-gm'));
      expect(component['inviteLink']()).not.toContain('role=');
      expect(component['inviteWords']()).toBe('招待リンクをコピー（GM）');
      fixture.detectChanges();

      // A link copied without looking the next time invites nobody in to run the room.
      fixture.destroy();
      fixture = TestBed.createComponent(PeerMenuComponent);
      expect(fixture.componentInstance['inviteWords']()).toBe('招待リンクをコピー');
    });

    it('says so when the server gives no invitation', async () => {
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        peerId: 'my-seat',
        isRoom: true,
        roomId: 'Ab3',
        roomName: '月夜の卓',
        password: '',
        hasPassword: false,
      } as never);
      vi.spyOn(Network.instance, 'requestInvite').mockResolvedValue({
        type: 'invite',
        role: 'pl',
        invite: null,
        expiresAt: null,
      });
      fixture = TestBed.createComponent(PeerMenuComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      await vi.waitFor(() => expect(component['serverInviteFailed']()).toBe(true));
    });

    it('puts its invitation away when the reader is no longer the game master, and asks again once they are', async () => {
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        peerId: 'my-seat',
        isRoom: true,
        roomId: 'Ab3',
        roomName: '月夜の卓',
        password: '',
        hasPassword: false,
      } as never);
      let failing = true;
      const requestInvite = vi
        .spyOn(Network.instance, 'requestInvite')
        .mockImplementation(async (role) =>
          failing
            ? { type: 'invite', role, invite: null, expiresAt: null }
            : { type: 'invite', role, invite: `signed-${role}`, expiresAt: Date.now() + 1e9 }
        );
      fixture = TestBed.createComponent(PeerMenuComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      await vi.waitFor(() => expect(component['serverInviteFailed']()).toBe(true));

      const settle = async () => {
        await Promise.resolve();
        fixture.detectChanges();
        await fixture.whenStable();
      };
      PeerCursor.myCursor.role = PeerRole.Player;
      await settle();
      expect(component['serverInviteFailed']()).toBe(false);
      expect(component['inviteLink']()).not.toContain('i=');
      const asked = requestInvite.mock.calls.length;

      failing = false;
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      await settle();

      await vi.waitFor(() => expect(component['inviteLink']()).toContain('i=signed-pl'));
      expect(requestInvite.mock.calls.length).toBeGreaterThan(asked);
      PeerCursor.myCursor.role = PeerRole.Player;
      await settle();
      expect(component['inviteLink']()).not.toContain('i=');
    });

    it('follows the config that loads after the panel opened at startup', () => {
      vi.spyOn(Network.instance, 'transport', 'get').mockReturnValue('skyway');
      fixture = TestBed.createComponent(PeerMenuComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      expect(root.querySelector('[data-testid="peer-menu-server-role"]')).toBeNull();

      loadConfig$.emit({ config: { transport: 'server' } });
      fixture.detectChanges();

      expect(root.querySelector('[data-testid="peer-menu-server-role"]')).not.toBeNull();
    });

    it('keeps an invitation to its own room, and asks again in another', async () => {
      const room = (roomKey: string) => {
        vi.spyOn(Network.instance, 'roomKey', 'get').mockReturnValue(roomKey);
      };
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        peerId: 'my-seat',
        isRoom: true,
        roomId: 'Ab3',
        roomName: '月夜の卓',
        password: '',
        hasPassword: false,
      } as never);
      room('room-a');
      const requestInvite = vi.spyOn(Network.instance, 'requestInvite').mockImplementation(async (role) => ({
        type: 'invite',
        role,
        invite: `signed-${Date.now()}`,
        expiresAt: Date.now() + 1e10,
      }));
      fixture = TestBed.createComponent(PeerMenuComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      const bump = async () => {
        TestBed.inject(ObjectChangeService).networkVersion.update((v) => v + 1);
        fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve, 20));
      };
      await vi.waitFor(() => expect(requestInvite).toHaveBeenCalled());
      await bump();
      const asked = requestInvite.mock.calls.length;

      await bump();
      expect(requestInvite).toHaveBeenCalledTimes(asked);

      room('room-b');
      await bump();
      expect(requestInvite.mock.calls.length).toBeGreaterThan(asked);
    });

    it('draws the role picker again from the role as it stands when the server keeps it', () => {
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        peerId: 'my-seat',
        isRoom: true,
        roomId: 'Ab3',
        roomName: '卓',
        password: '',
        hasPassword: false,
      } as never);
      vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([
        { peerId: 'other-peer', isOpen: true },
      ] as never);
      fixture = TestBed.createComponent(PeerMenuComponent);
      fixture.detectChanges();
      const picker = () =>
        (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
          '[data-testid="peer-menu-role-other-peer"]'
        );
      const before = picker();
      expect(before).not.toBeNull();

      localDispatch('ROLE_REJECTED', { peerId: 'other-peer', role: 'guest', reason: 'not-logged-in' }, '@authority');
      fixture.detectChanges();

      expect(picker()).not.toBe(before);
    });

    describe('deleting the room', () => {
      const ROOM_KEY = '0123456789abcdef0123456789abcdef';
      const deleteButton = () =>
        (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
          '[data-testid="peer-menu-delete-room"]'
        );
      const failure = () =>
        (fixture.nativeElement as HTMLElement)
          .querySelector('[data-testid="peer-menu-delete-room-failed"]')
          ?.textContent?.trim();

      beforeEach(() => {
        vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
          peerId: 'my-seat',
          isRoom: true,
          roomId: 'Ab3',
          roomName: '月夜の卓',
          password: '',
          hasPassword: false,
        } as never);
        vi.spyOn(Network.instance, 'roomKey', 'get').mockReturnValue(ROOM_KEY);
        vi.spyOn(Network.instance, 'requestInvite').mockImplementation(async (role) => ({
          type: 'invite',
          role,
          invite: `signed-${role}`,
          expiresAt: Date.now() + 1e9,
        }));
      });

      it('offers to go back into the room only while the seat is let out for the page left alone', () => {
        const idleSeat = TestBed.inject(IdleSeatService);
        const comeBack = vi.spyOn(Network, 'comeBackFromIdle').mockImplementation(() => {});
        fixture = TestBed.createComponent(PeerMenuComponent);
        const button = () =>
          (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
            '[data-testid="peer-menu-come-back"]'
          );
        fixture.detectChanges();
        expect(button()).toBeNull();

        idleSeat.markLeft();
        fixture.detectChanges();
        button()!.click();

        expect(comeBack).toHaveBeenCalledTimes(1);
        expect(idleSeat.leftAlone()).toBe(false);
      });

      it('says some features are kept from the reader only while the room server is behind this client', () => {
        const version = vi.spyOn(Network, 'serverProtocolVersion', 'get').mockReturnValue(PROTOCOL_VERSION);
        const word = () =>
          (fixture.nativeElement as HTMLElement)
            .querySelector('[data-testid="peer-menu-server-behind"]')
            ?.textContent?.trim();
        localDispatch('CONNECT_PEER', { peerId: '@authority' });
        fixture = TestBed.createComponent(PeerMenuComponent);
        fixture.detectChanges();
        expect(word()).toBeUndefined();

        version.mockReturnValue(PROTOCOL_VERSION - 1);
        localDispatch('PEER_RECONNECT', { peerId: 'my-seat', state: 'recovered' });
        fixture.detectChanges();

        expect(word()).toContain(TestBed.inject(TRANSLATE_FN)('feature.lobby.peerMenu.serverBehind'));
      });

      it('lets a GM delete the room it is in, by its key', async () => {
        const remove = vi.spyOn(TestBed.inject(RoomDeletionService), 'delete').mockResolvedValue('deleted');
        fixture = TestBed.createComponent(PeerMenuComponent);
        fixture.detectChanges();
        unfold('settings');

        deleteButton()!.click();
        await vi.waitFor(() => expect(remove).toHaveBeenCalled());
        fixture.detectChanges();

        expect(remove).toHaveBeenCalledWith({ roomKey: ROOM_KEY, name: '月夜の卓', id: 'Ab3' });
        expect(failure()).toBeUndefined();
      });

      it('says why the room could not be deleted', async () => {
        const t = TestBed.inject(TRANSLATE_FN);
        vi.spyOn(TestBed.inject(RoomDeletionService), 'delete').mockResolvedValue('failed');
        fixture = TestBed.createComponent(PeerMenuComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
        unfold('settings');

        await component.deleteRoom();
        fixture.detectChanges();

        expect(failure()).toBe(t('feature.lobby.deleteRoom.failed'));
      });

      it('offers nobody but a GM to delete the room', () => {
        PeerCursor.myCursor.role = PeerRole.Player;
        fixture = TestBed.createComponent(PeerMenuComponent);
        fixture.detectChanges();
        unfold('settings');

        expect(deleteButton()).toBeNull();
      });
    });

    it('asks the server to change somebody’s role, leaving their cursor for the server to change', () => {
      vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
      const send = vi.spyOn(Network.instance, 'send').mockImplementation(() => {});

      component.reassignRole('other-peer', PeerRole.Guest);

      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({ eventName: 'ROLE_REQUEST', data: { peerId: 'other-peer', role: PeerRole.Guest } }),
        '@authority'
      );
      expect(other.role).toBe(PeerRole.Player);
    });
  });

  describe('findPeerTimeReceive', () => {
    it('returns when a peer was last heard from', () => {
      const cursor = new PeerCursor();
      cursor.initialize();
      cursor.peerId = 'peer-test';
      cursor.timestampReceive = 1234567890;

      expect(component.findPeerTimeReceive('peer-test')).toBe(1234567890);
    });

    it('returns nothing for a peer not yet heard from', () => {
      const cursor = new PeerCursor();
      cursor.initialize();
      cursor.peerId = 'peer-new';

      expect(component.findPeerTimeReceive('peer-new')).toBe(-1);
    });

    it('returns zero for a peer that is not there', () => {
      expect(component.findPeerTimeReceive('nonexistent')).toBe(0);
    });
  });

  describe('when each of the others last answered, in a room on a room server', () => {
    let other: PeerCursor;

    beforeEach(() => {
      vi.useFakeTimers({ now: new Date('2026-11-07T21:30:00'), toFake: ['Date', 'setInterval', 'clearInterval'] });
      vi.spyOn(Network.instance, 'transport', 'get').mockReturnValue('server');
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        peerId: 'my-peer-id',
        userId: 'my-user',
        roomId: 'Ab3',
        roomName: '卓',
        isRoom: true,
        isOpen: true,
        password: '',
        hasPassword: false,
      } as never);
      vi.spyOn(Network.instance, 'isOpen', 'get').mockReturnValue(true);
      vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([
        { peerId: 'other-peer', isOpen: true },
      ] as never);
      PeerCursor.createMyCursor();
      other = new PeerCursor();
      other.peerId = 'other-peer';
      other.name = '葵';
      other.initialize();
      other.timestampReceive = 1;
      other.timeLatency = 99999;
    });

    afterEach(() => {
      fixture.destroy();
      other.destroy();
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('shows when the server last heard from them, and no round trip of the heartbeats it does not send', () => {
      vi.spyOn(Network.instance, 'heardAt').mockImplementation((peerId) =>
        peerId === 'other-peer' ? new Date('2026-11-07T21:29:48').getTime() : null
      );
      fixture = TestBed.createComponent(PeerMenuComponent);
      component = fixture.componentInstance;
      component.dispDetailFlag.set(true);
      fixture.detectChanges();

      const root = fixture.nativeElement as HTMLElement;
      expect(root.textContent).toContain('21:29:48');
      expect(root.textContent).not.toContain('[-:--:--]');
      expect(root.textContent).not.toContain('99.999');
      expect(component.findPeerTimeReceive('nobody')).toBe(0);
    });

    it('asks the server while the panel is open, and stops once it closes', () => {
      vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
      vi.spyOn(Network.instance, 'isAuthorityOpen', 'get').mockReturnValue(true);
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      pageActivity.noteInput();
      const ask = vi.spyOn(Network.instance, 'askSeen');
      const watch = vi.spyOn(Network.instance, 'watchLink');
      fixture = TestBed.createComponent(PeerMenuComponent);
      fixture.detectChanges();
      expect(ask).toHaveBeenCalledTimes(1);
      expect(watch).toHaveBeenLastCalledWith(true);

      fixture.destroy();
      expect(watch).toHaveBeenLastCalledWith(false);
    });
  });

  describe('how each of the others is reached and how far the sync has come', () => {
    let links: WritableSignal<readonly PeerLinkRow[]>;
    let progress: WritableSignal<SyncProgress>;
    let stopWatching: ReturnType<typeof vi.fn>;
    let watch: ReturnType<typeof vi.fn>;
    let transport: 'skyway' | 'server';
    let resize: ((width: number) => void) | null;
    let aoi: PeerCursor;

    const root = () => fixture.nativeElement as HTMLElement;
    const rows = () => [...root().querySelectorAll<HTMLElement>('[data-testid="peer-menu-row"]')];
    const rowOf = (peerId: string) => root().querySelector<HTMLElement>(`[data-peer-id="${peerId}"]`)!;
    const mark = (peerId: string) => rowOf(peerId).querySelector<HTMLElement>('[data-testid="peer-menu-link"]')!;
    const word = (peerId: string) => rowOf(peerId).querySelector<HTMLElement>('[data-testid="peer-menu-link-word"]');
    const hint = (peerId: string) => rowOf(peerId).querySelector<HTMLElement>('[data-testid="peer-menu-link-hint"]');
    const sync = () => root().querySelector<HTMLElement>('[data-testid="peer-menu-sync"]');
    const open = () => {
      fixture = TestBed.createComponent(PeerMenuComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    };
    const showDetails = () => {
      component.dispDetailFlag.set(true);
      fixture.detectChanges();
    };

    beforeEach(() => {
      fixture.destroy();
      links = signal<readonly PeerLinkRow[]>([]);
      progress = signal<SyncProgress>({ state: 'idle', count: 0 });
      stopWatching = vi.fn();
      watch = vi.fn(() => stopWatching);
      const service = TestBed.inject(PeerLinkService) as unknown as Record<string, unknown>;
      service['links'] = links;
      service['syncProgress'] = progress;
      service['watch'] = watch;
      transport = 'skyway';
      vi.spyOn(Network.instance, 'transport', 'get').mockImplementation(() => transport);
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        peerId: 'my-peer-id',
        userId: 'my-user',
        roomId: 'Ab3',
        roomName: '卓',
        isRoom: true,
        isOpen: true,
        password: '',
        hasPassword: false,
      } as never);
      vi.spyOn(Network.instance, 'isOpen', 'get').mockReturnValue(true);
      resize = null;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private readonly told: (entries: { contentRect: { width: number; height: number } }[]) => void) {}
          observe(): void {
            resize = (width) => this.told([{ contentRect: { width, height: 10 } }]);
          }
          disconnect(): void {
            resize = null;
          }
        }
      );
      PeerCursor.createMyCursor();
      aoi = new PeerCursor();
      aoi.peerId = 'peer-aoi';
      aoi.name = '葵';
      aoi.initialize();
      aoi.timestampReceive = new Date('2026-11-07T21:29:48').getTime();
    });

    afterEach(() => {
      fixture.destroy();
      aoi.destroy();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('stands in a band in no more parts than there are: the room, everybody in it, and what is folded away', () => {
      links.set([{ peerId: 'peer-aoi', state: 'direct' }] as never);
      open();
      const parts = [...root().children];
      const partOf = (id: string) => parts.findIndex((part) => part.querySelector(`[data-testid="${id}"]`));

      expect(parts).toHaveLength(3);
      expect(
        [
          'peer-menu-room',
          'peer-menu-count',
          'peer-menu-own-row',
          'peer-menu-row',
          'peer-menu-trouble',
          'peer-menu-settings',
        ].map(partOf)
      ).toEqual([0, 1, 1, 1, 2, 2]);
    });

    it('shows the picture of somebody whose picture comes after them', () => {
      links.set([{ peerId: 'peer-aoi', state: 'direct' }] as never);
      const picture = vi.spyOn(aoi, 'image', 'get').mockReturnValue(null as never);
      open();
      const face = () => rowOf('peer-aoi').querySelector('img')?.getAttribute('src') ?? null;
      expect(face()).toBeNull();

      picture.mockReturnValue({ url: 'blob:aoi' } as never);
      TestBed.inject(ObjectChangeService).fileVersion.update((version) => version + 1);
      fixture.detectChanges();

      expect(face()).toBe('blob:aoi');
    });

    it('draws a row for every link, with the name its cursor carries or the start of its id before one arrives', () => {
      links.set([
        { peerId: 'peer-aoi', state: 'direct' },
        { peerId: 'peer-without-cursor', state: 'failed' },
      ]);
      open();

      expect(rows()).toHaveLength(2);
      expect(rowOf('peer-aoi').textContent).toContain('葵');
      expect(rowOf('peer-without-cursor').textContent).toContain('peer-w');
    });

    it('follows a rename and a cursor arriving as they are told, without a tick of the clock', async () => {
      links.set([
        { peerId: 'peer-aoi', state: 'direct' },
        { peerId: 'peer-late', state: 'direct' },
      ]);
      open();
      const tick = vi.spyOn(component, 'dispInfo');

      aoi.name = '茜';
      TestBed.inject(ObjectChangeService).notifyChanged(aoi.identifier);
      const late = new PeerCursor();
      late.peerId = 'peer-late';
      late.name = '遅れた人';
      late.initialize();
      TestBed.inject(ObjectChangeService).notifyCollectionChanged(PeerCursor.aliasName);
      await fixture.whenStable();

      expect(tick).not.toHaveBeenCalled();
      expect(rowOf('peer-aoi').textContent).toContain('茜');
      expect(rowOf('peer-late').textContent).toContain('遅れた人');
      late.destroy();
    });

    it('says nothing of a link that stands as it should until the details are asked for', () => {
      links.set([
        { peerId: 'peer-aoi', state: 'direct' },
        { peerId: 'peer-far', state: 'turn' },
      ]);
      open();
      expect([mark('peer-aoi'), mark('peer-far')]).toEqual([null, null]);
      expect(rowOf('peer-aoi').dataset['link']).toBe('direct');

      showDetails();

      expect(mark('peer-aoi').textContent?.trim()).toBe('link');
      expect(mark('peer-aoi').getAttribute('aria-label')).toBe('直接');
      expect(word('peer-aoi')).toBeNull();
      expect(mark('peer-far').textContent?.trim()).toBe('alt_route');
      expect(word('peer-far')!.textContent?.trim()).toBe('中継サーバー経由');
      expect([hint('peer-aoi'), hint('peer-far')]).toEqual([null, null]);
    });

    it('unfolds what mends a connection as something goes wrong with it, and leaves folding it to the reader', () => {
      links.set([{ peerId: 'peer-aoi', state: 'direct' }]);
      open();
      const head = () => root().querySelector<HTMLElement>('[data-testid="peer-menu-trouble"]')!;
      const isOpen = () => head().getAttribute('aria-expanded') === 'true';
      expect(isOpen()).toBe(false);

      links.set([{ peerId: 'peer-aoi', state: 'relayed' }]);
      fixture.detectChanges();
      expect(isOpen()).toBe(true);
      head().click();
      fixture.detectChanges();
      links.set([{ peerId: 'peer-aoi', state: 'failed' }]);
      fixture.detectChanges();
      expect(isOpen()).toBe(false);
    });

    it('heads the list with the reader, whose name, icon and role are changed from their row', () => {
      PeerCursor.myCursor.name = 'わたし';
      links.set([{ peerId: 'peer-aoi', state: 'direct' }]);
      open();
      const own = root().querySelector<HTMLElement>('[data-testid="peer-menu-own-row"]')!;
      expect(own.textContent).toContain('わたし（あなた）');
      expect(own.compareDocumentPosition(rows()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(root().querySelector('[data-testid="peer-menu-count"]')!.textContent).toContain('2');
      expect(root().querySelector('input[name="peer-name"]')).toBeNull();

      unfold('edit-self');

      expect(root().querySelector('input[name="peer-name"]')).not.toBeNull();
    });

    it('leaves the room from beside its name, asking whatever leaving would lose', () => {
      const leave = vi.spyOn(TestBed.inject(LeaveRoomService), 'leave').mockResolvedValue(true);
      open();

      root().querySelector<HTMLElement>('[data-testid="peer-menu-leave"]')!.click();

      expect(leave).toHaveBeenCalledExactlyOnceWith(window, { always: true });
    });

    it('copies the link at one press, saying what it invites to, and keeps what was chosen for the next time', async () => {
      const copy = vi.spyOn(TestBed.inject(ClipboardService), 'copy').mockResolvedValue(true);
      open();
      const button = () => root().querySelector<HTMLElement>('[data-testid="peer-menu-invite-copy"]')!;
      expect(root().querySelector('[data-testid="peer-menu-invitation"]')).toBeNull();
      button().click();
      await vi.waitFor(() => expect(copy).toHaveBeenCalledWith(component['inviteLink']()));

      unfold('invite-settings');
      root().querySelector<HTMLElement>(`[data-testid="peer-menu-invite-role-${PeerRole.Guest}"]`)!.click();
      fixture.detectChanges();
      fixture.destroy();
      open();

      expect(button().textContent).toContain('招待リンクをコピー（見学）');
    });

    it('says a peer is reached through others only, in the warning colour, and explains under the row', () => {
      links.set([{ peerId: 'peer-aoi', state: 'relayed' }]);
      open();

      expect(mark('peer-aoi').textContent?.trim()).toBe('people');
      expect(word('peer-aoi')!.textContent?.trim()).toBe('他の人経由のみ');
      expect(word('peer-aoi')!.parentElement!.className).toContain('text-ui-warning');
      expect(hint('peer-aoi')!.textContent?.trim()).toBe(
        'この人とは直接つながっていません。部屋のデータは他の人から受け取ります。'
      );
    });

    it('says a peer is being reconnected to, in the accent colour, with nothing under the row', () => {
      links.set([{ peerId: 'peer-aoi', state: 'reconnecting' }]);
      open();

      expect(mark('peer-aoi').textContent?.trim()).toBe('sync');
      expect(word('peer-aoi')!.textContent?.trim()).toBe('再接続中');
      expect(word('peer-aoi')!.parentElement!.className).toContain('text-ui-accent');
      expect(hint('peer-aoi')).toBeNull();
    });

    it('says a peer cannot be connected to, in the danger colour, and explains under the row', () => {
      links.set([{ peerId: 'peer-aoi', state: 'failed' }]);
      open();

      expect(mark('peer-aoi').textContent?.trim()).toBe('link_off');
      expect(word('peer-aoi')!.textContent?.trim()).toBe('接続できません（再試行中）');
      expect(word('peer-aoi')!.parentElement!.className).toContain('text-ui-danger');
      expect(hint('peer-aoi')).not.toBeNull();
    });

    it('gives the five states five icons and, but for the direct one, five words', () => {
      const states = ['direct', 'turn', 'relayed', 'reconnecting', 'failed'] as const;
      links.set(states.map((state) => ({ peerId: `peer-${state}`, state })));
      open();
      showDetails();

      const icons = states.map((state) => mark(`peer-${state}`).textContent?.trim());
      const words = states.map((state) => word(`peer-${state}`)?.textContent?.trim() ?? '');
      expect(new Set(icons).size).toBe(5);
      expect(new Set(words).size).toBe(5);
    });

    it('follows a link as it changes, drawing the row again', () => {
      links.set([{ peerId: 'peer-aoi', state: 'reconnecting' }]);
      open();
      expect(word('peer-aoi')!.textContent).toContain('再接続中');

      links.set([{ peerId: 'peer-aoi', state: 'direct' }]);
      fixture.detectChanges();

      expect(word('peer-aoi')).toBeNull();
    });

    it('adds the last answer and the id to a row in any state with the details asked for', () => {
      links.set([{ peerId: 'peer-aoi', state: 'failed' }]);
      open();
      const row = rowOf('peer-aoi');
      expect(row.querySelector('[data-testid="peer-menu-last-answer"]')).toBeNull();
      expect(row.querySelector<HTMLElement>('[data-testid="peer-menu-row-name"]')!.title).toContain(
        'peer-a ・ 21:29:48'
      );
      showDetails();

      expect(row.querySelector('[data-testid="peer-menu-last-answer"]')!.textContent).toContain('21:29:48');
      expect(row.textContent).toContain('peer-a');
      expect(row.textContent).toContain('PL');
    });

    it('lets the game master give a role from a row in any state', () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      links.set([{ peerId: 'peer-aoi', state: 'relayed' }]);
      open();

      const picker = rowOf('peer-aoi').querySelector<HTMLSelectElement>('[data-testid="peer-menu-role-peer-aoi"]')!;
      picker.selectedIndex = [...picker.options].findIndex((option) => option.textContent?.includes('見学'));
      picker.dispatchEvent(new Event('change'));

      expect(aoi.role).toBe(PeerRole.Guest);
    });

    describe('having somebody leave', () => {
      const more = () => rowOf('peer-aoi').querySelector<HTMLButtonElement>('[data-testid="peer-menu-more-peer-aoi"]');

      beforeEach(() => links.set([{ peerId: 'peer-aoi', state: 'direct' }]));

      it('is offered on the rows of those who may be made to leave alone', () => {
        const mayExpel = vi.spyOn(TestBed.inject(ExpelService), 'mayExpel').mockReturnValue(false);
        open();
        expect(more()).toBeNull();

        fixture.destroy();
        mayExpel.mockReturnValue(true);
        open();
        expect(more()?.getAttribute('aria-label')).toContain('さんの操作');
      });

      it('asks first, and does it as answered', async () => {
        const expelling = TestBed.inject(ExpelService);
        vi.spyOn(expelling, 'mayExpel').mockReturnValue(true);
        const expel = vi.spyOn(expelling, 'expel').mockImplementation(() => undefined);
        const menu = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
        const ask = vi.spyOn(TestBed.inject(ModalService), 'openLazy').mockResolvedValue(null);
        const show = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => undefined);
        open();
        const act = async () => {
          more()!.click();
          menu.mock.lastCall![1][0].action!();
          await vi.waitFor(() => expect(ask).toHaveBeenCalled());
          await Promise.resolve();
        };

        await act();
        expect(expel).not.toHaveBeenCalled();

        ask.mockResolvedValue({ bar: false });
        await act();
        await vi.waitFor(() => expect(expel).toHaveBeenCalledWith('peer-aoi', false));
        expect(show).toHaveBeenCalledWith(expect.stringContaining('退室させました'));
      });
    });

    it('watches the links while it is open, and stops once it closes', () => {
      open();
      expect(watch).toHaveBeenCalledTimes(1);
      expect(stopWatching).not.toHaveBeenCalled();

      fixture.destroy();

      expect(stopWatching).toHaveBeenCalledTimes(1);
    });

    describe('where the panel is narrow', () => {
      beforeEach(() => {
        links.set([{ peerId: 'peer-aoi', state: 'failed' }]);
        open();
      });

      const list = () => root().querySelector<HTMLElement>('[data-testid="peer-menu-peers"]')!;
      const isUnder = () => word('peer-aoi')!.parentElement!.classList.contains('basis-full');

      it('says how a link stands beside the name from 320px up, and in a line under it below that, where it wraps', () => {
        resize!(320);
        fixture.detectChanges();
        expect([list().hasAttribute('data-narrow'), isUnder()]).toEqual([false, false]);

        resize!(280);
        fixture.detectChanges();
        expect([list().hasAttribute('data-narrow'), isUnder()]).toEqual([true, true]);
        expect(word('peer-aoi')!.className).not.toContain('truncate');
        expect(hint('peer-aoi')!.className).not.toContain('truncate');

        resize!(400);
        fixture.detectChanges();
        expect([list().hasAttribute('data-narrow'), isUnder()]).toEqual([false, false]);
      });
    });

    describe('the sync of this seat', () => {
      it('says nothing before there is anything to say', () => {
        open();
        expect(sync()).toBeNull();
      });

      it('says how many objects are still to come while receiving, over a bar, and follows the count', () => {
        progress.set({ state: 'receiving', count: 128 });
        open();

        expect(sync()!.textContent).toContain('部屋のデータを受け取っています（残り128件）');
        expect(sync()!.querySelector('[role="progressbar"]')).not.toBeNull();

        progress.set({ state: 'receiving', count: 64 });
        fixture.detectChanges();
        expect(sync()!.textContent).toContain('残り64件');
        expect(sync()!.textContent).not.toContain('%');
      });

      it('says the room is up to date once settled, and keeps saying so, with no bar', () => {
        progress.set({ state: 'settled', count: 0 });
        open();

        expect(sync()!.textContent).toContain('部屋のデータは最新です');
        expect(sync()!.querySelector('[role="progressbar"]')).toBeNull();
      });

      it('says there is nobody to receive from, though there is nobody to ask for a fresh sync either', () => {
        vi.spyOn(Network.instance, 'peerIds', 'get').mockReturnValue([]);
        progress.set({ state: 'nobody', count: 0 });
        open();

        expect(component.canRequestFullSync).toBe(false);
        expect(sync()!.textContent).toContain('部屋のデータを受け取れる相手がいません');
        expect(sync()!.className).toContain('text-ui-danger');
      });

      it('says receiving has stalled, and goes back to the count once it moves', () => {
        progress.set({ state: 'stalled', count: 9 });
        open();
        expect(sync()!.textContent).toContain(
          '受け取りが止まっています。回線が混んでいるか、相手とつながっていません。'
        );
        expect(sync()!.className).toContain('text-ui-warning');

        progress.set({ state: 'receiving', count: 8 });
        fixture.detectChanges();
        expect(sync()!.textContent).not.toContain('受け取りが止まっています');
        expect(sync()!.textContent).toContain('残り8件');
      });

      it('stands above the button that asks for a fresh sync', () => {
        vi.spyOn(Network.instance, 'peerIds', 'get').mockReturnValue(['peer-aoi']);
        progress.set({ state: 'settled', count: 0 });
        open();
        unfold('trouble');

        const button = [...root().querySelectorAll('button')].find((b) =>
          b.textContent?.includes('部屋のデータを同期し直す')
        )!;
        expect(sync()!.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      });
    });

    describe('on a room server', () => {
      beforeEach(() => {
        transport = 'server';
        vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
        vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([
          { peerId: 'peer-aoi', isOpen: true },
        ] as never);
        links.set([{ peerId: 'peer-other', state: 'failed' }]);
        progress.set({ state: 'stalled', count: 5 });
      });

      it('draws its rows from the members the server gives, with no mark, word or explanation', () => {
        open();

        expect(rows().map((row) => row.dataset['peerId'])).toEqual(['peer-aoi']);
        expect(root().querySelector('[data-testid="peer-menu-link"]')).toBeNull();
        expect(root().querySelector('[data-testid="peer-menu-link-word"]')).toBeNull();
        expect(root().querySelector('[data-testid="peer-menu-link-hint"]')).toBeNull();
        expect(rowOf('peer-aoi').hasAttribute('data-link')).toBe(false);
      });

      it('has the name and the role alone on a row, and the id and the time under them with the details asked for', () => {
        open();
        const row = rowOf('peer-aoi');
        const told = () => [...row.children].map((child) => child.textContent?.trim()).filter((words) => words);
        expect(told()).toEqual(['葵', '葵', 'PL']);

        showDetails();

        expect(told().at(-1)).toMatch(/^peer-a\s*\[-:--:--\]$/);
      });

      it('says nothing of the sync and does not watch the links', () => {
        open();

        expect(sync()).toBeNull();
        expect(watch).not.toHaveBeenCalled();
      });
    });
  });

  describe('findPeerTimeLatency', () => {
    it('returns the latency of a peer in seconds', () => {
      const cursor = new PeerCursor();
      cursor.initialize();
      cursor.peerId = 'peer-lat';
      cursor.timeLatency = 500;

      expect(component.findPeerTimeLatency('peer-lat')).toBe(0.5);
    });

    it('returns a dash for one that is not there', () => {
      expect(component.findPeerTimeLatency('nonexistent')).toBe('--');
    });
  });

  describe('the seat’s own id', () => {
    beforeEach(() => {
      PeerCursor.createMyCursor();
    });

    it('is labelled, and reads ??? until the connection is open', () => {
      vi.spyOn(Network, 'isOpen', 'get').mockReturnValue(false);
      fixture.detectChanges();

      const id = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="peer-menu-own-id"]')!;
      expect(id.textContent?.trim()).toBe('ID：???');
    });
  });
});
