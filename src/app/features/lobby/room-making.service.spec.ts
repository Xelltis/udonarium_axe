import { TestBed } from '@angular/core/testing';
import { ServerAuthService } from '@axe/application/lobby/server-auth.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { loadConfig$ } from '@axe/core/event/domain-events';
import { RoomMakingService } from '@axe/features/lobby/room-making.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('making a room', () => {
  let making: RoomMakingService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    making = TestBed.inject(RoomMakingService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('asks for a login first once the config names a room server, though it loads after a panel asked', async () => {
    const login = vi.spyOn(TestBed.inject(ServerAuthService), 'startLogin').mockResolvedValue(undefined as never);
    const open = vi.spyOn(TestBed.inject(ModalService), 'open').mockResolvedValue(true);
    expect(making.mustLogIn()).toBe(false);

    loadConfig$.emit({ config: { transport: 'server' } });

    expect(making.mustLogIn()).toBe(true);
    expect(await making.create()).toBeNull();
    expect(login).toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('answers whether a room was made, or the dialog closed without one', async () => {
    const open = vi.spyOn(TestBed.inject(ModalService), 'open').mockResolvedValue(true);
    expect(await making.create()).toBe(true);

    open.mockResolvedValue(null);
    expect(await making.create()).toBe(false);
  });
});
