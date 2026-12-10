import { TestBed } from '@angular/core/testing';
import { ReplayRecorderService } from '@axe/application/replay/replay-recorder.service';
import { ReplayStateService } from '@axe/application/replay/replay-state.service';
import { Network } from '@axe/core/network/network';
import { localDispatch } from '@axe/core/network/network-messaging';
import { lazyLoadsSettled } from '@axe/core/util/lazy-loads';
import { ReplayEventHandlerService } from '@axe/features/replay/replay-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ReplayEventHandlerService', () => {
  let recorder: { stop: ReturnType<typeof vi.fn> };

  function recordingOf(room: string | null): void {
    TestBed.inject(ReplayStateService).recordingSignal().set(room);
  }

  async function openNetwork(): Promise<void> {
    localDispatch('OPEN_NETWORK', { peerId: 'peer-a' });
    await lazyLoadsSettled();
  }

  beforeEach(() => {
    recorder = { stop: vi.fn(async () => recordingOf(null)) };

    vi.spyOn(Network, 'peerContext', 'get').mockReturnValue({ roomName: '第一夜' } as never);
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: ReplayRecorderService, useValue: recorder }],
    });
    recordingOf('第一夜');
    TestBed.inject(ReplayEventHandlerService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not start recording by itself', async () => {
    recordingOf(null);
    await openNetwork();
    expect(recorder.stop).not.toHaveBeenCalled();
  });

  it('closes the recording when the table changes', async () => {
    vi.spyOn(Network, 'peerContext', 'get').mockReturnValue({ roomName: '第二夜' } as never);
    await openNetwork();

    expect(recorder.stop).toHaveBeenCalledTimes(1);
  });

  it('closes it on leaving the room', async () => {
    vi.spyOn(Network, 'peerContext', 'get').mockReturnValue({ roomName: '' } as never);
    await openNetwork();

    expect(recorder.stop).toHaveBeenCalledTimes(1);
  });

  it('leaves it open while the table stays the same', async () => {
    await openNetwork();
    expect(recorder.stop).not.toHaveBeenCalled();
  });

  it('does nothing while nothing is being recorded', async () => {
    recordingOf(null);
    vi.spyOn(Network, 'peerContext', 'get').mockReturnValue({ roomName: '' } as never);
    await openNetwork();

    expect(recorder.stop).not.toHaveBeenCalled();
  });
});
