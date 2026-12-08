import { TestBed } from '@angular/core/testing';
import { LinkDropHistoryService } from '@axe/application/lobby/link-drop-history.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import {
  type NetworkErrorEvent,
  type NetworkPeerEvent,
  type PeerReconnectEvent,
} from '@axe/application/sync/object-change-network-helpers';
import { EventChannel } from '@axe/core/event/event-channel';
import { Network } from '@axe/core/network/network';
import { LINK_DROPS_KEPT } from '@axe/domain/peer/link-drop';

/** The network channels the service listens to, which only the message channel fires on the real one. */
class StubObjectChange {
  readonly peerReconnect$ = new EventChannel<PeerReconnectEvent>();
  readonly networkOpen$ = new EventChannel<NetworkPeerEvent>();
  readonly networkError$ = new EventChannel<NetworkErrorEvent>();
}

describe('LinkDropHistoryService', () => {
  const START = new Date(2026, 11, 2, 21, 5, 0).getTime();
  let stub: StubObjectChange;
  let service: LinkDropHistoryService;
  let authority: string | null;

  const link = (state: PeerReconnectEvent['state'], peerId = 'my-seat') => stub.peerReconnect$.emit({ peerId, state });
  /** A drop of the given length, recorded as the link comes back, as the reader is told it did. */
  const drop = (ms: number) => {
    link('retrying');
    vi.advanceTimersByTime(ms);
    link('recovered');
    service.record();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: START });
    authority = '@authority';
    vi.spyOn(Network, 'peerId', 'get').mockReturnValue('my-seat');
    vi.spyOn(Network, 'authorityPeerId', 'get').mockImplementation(() => authority);
    stub = new StubObjectChange();
    TestBed.configureTestingModule({ providers: [{ provide: ObjectChangeService, useValue: stub }] });
    service = TestBed.inject(LinkDropHistoryService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('records a drop from the first word that the link is down to the word that it is back', () => {
    link('retrying');
    vi.advanceTimersByTime(5_000);
    link('retrying');
    vi.advanceTimersByTime(37_000);
    link('recovered');
    vi.advanceTimersByTime(3_000);
    service.record();

    expect(service.drops()).toEqual([{ at: START, ms: 42_000 }]);
  });

  it('records a link back on one the server asked for as well', () => {
    link('retrying');
    vi.advanceTimersByTime(12_000);
    link('resumed');
    service.record();

    expect(service.drops()).toEqual([{ at: START, ms: 12_000 }]);
  });

  it('keeps the newest first', () => {
    drop(11_000);
    vi.advanceTimersByTime(60_000);
    drop(72_000);

    expect(service.drops()).toEqual([
      { at: START + 71_000, ms: 72_000 },
      { at: START, ms: 11_000 },
    ]);
  });

  it(`keeps no more than ${LINK_DROPS_KEPT}, letting the oldest go`, () => {
    for (let n = 1; n <= LINK_DROPS_KEPT + 2; n++) drop(n * 1_000);

    expect(service.drops()).toHaveLength(LINK_DROPS_KEPT);
    expect(service.drops()[0].ms).toBe((LINK_DROPS_KEPT + 2) * 1_000);
    expect(service.drops().at(-1)?.ms).toBe(3_000);
  });

  it('records each drop once, however often it is told to', () => {
    drop(15_000);
    service.record();

    expect(service.drops()).toHaveLength(1);
  });

  it('records nothing for a link given up, nor for a link back it never heard go down', () => {
    link('retrying');
    vi.advanceTimersByTime(15_000);
    link('failed');
    service.record();
    link('resumed');
    service.record();

    expect(service.drops()).toEqual([]);
  });

  it('takes no drop it was not told to record for a later link back', () => {
    link('retrying');
    vi.advanceTimersByTime(3_000);
    link('recovered');
    vi.advanceTimersByTime(60_000);
    link('recovered');
    service.record();
    expect(service.drops()).toEqual([]);

    link('retrying');
    vi.advanceTimersByTime(20_000);
    link('recovered');
    service.record();
    expect(service.drops()).toEqual([{ at: START + 63_000, ms: 20_000 }]);
  });

  it('pays no heed to the links of other seats, nor to any link without a room server', () => {
    link('retrying', 'peer-a');
    vi.advanceTimersByTime(15_000);
    link('recovered', 'peer-a');
    service.record();

    authority = null;
    drop(15_000);

    expect(service.drops()).toEqual([]);
  });

  it('forgets every drop, and the one under way, once the session opens anew or ends with an error', () => {
    drop(15_000);
    link('retrying');
    stub.networkOpen$.emit({ peerId: 'my-seat' });
    vi.advanceTimersByTime(15_000);
    link('recovered');
    service.record();
    expect(service.drops()).toEqual([]);

    drop(15_000);
    link('retrying');
    stub.networkError$.emit({ errorType: 'unreachable', errorMessage: '' });
    link('recovered');
    service.record();
    expect(service.drops()).toEqual([]);
  });

  it('forgets every drop when cleared', () => {
    drop(15_000);
    drop(20_000);

    service.clear();

    expect(service.drops()).toEqual([]);
  });
});
