import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { LinkDropHistoryService } from '@axe/application/lobby/link-drop-history.service';
import { RESUME_GRACE_MS } from '@axe/application/lobby/link-watch.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { Network } from '@axe/core/network/network';
import { PeerSessionGrade } from '@axe/core/network/peer-session-state';
import { pageActivity } from '@axe/core/network/server/page-activity';
import { LinkDrop } from '@axe/domain/peer/link-drop';
import { PeerLinkQuality, POOR_SILENCE_MS } from '@axe/domain/peer/peer-link-quality';
import { ConnectionQualityComponent } from '@axe/features/widgets/connection-quality/connection-quality.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

interface ComponentInternals {
  links: () => {
    peerId: string;
    name: string;
    quality: PeerLinkQuality;
    ping: number;
    isRelayed: boolean;
    heardAt?: number | null;
  }[];
  worst: () => PeerLinkQuality;
  hasRelayedLink: () => boolean;
  close: () => void;
}

function peerContext(peerId: string, overrides: Record<string, unknown> = {}) {
  return {
    peerId,
    isOpen: true,
    session: {
      grade: PeerSessionGrade.HIGH,
      ping: 40,
      health: 1,
      speed: 1,
      description: 'host',
      ...(overrides['session'] as Record<string, unknown>),
    },
    ...overrides,
  };
}

describe('ConnectionQualityComponent', () => {
  let fixture: ComponentFixture<ConnectionQualityComponent>;
  let internals: ComponentInternals;
  let objectChange: ObjectChangeService;
  let widgets: WidgetVisibilityService;

  function panel(): HTMLElement | null {
    return fixture.nativeElement.querySelector('.connection-quality');
  }

  function create(visible = true) {
    fixture = TestBed.createComponent(ConnectionQualityComponent);
    internals = fixture.componentInstance as unknown as ComponentInternals;
    objectChange = TestBed.inject(ObjectChangeService);
    widgets = TestBed.inject(WidgetVisibilityService);
    widgets.connectionQuality.set(visible);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    localStorage.clear();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    await TestBed.configureTestingModule({
      imports: [ConnectionQualityComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('draws nothing while the widget is hidden', () => {
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([peerContext('peer-a')] as never);
    create(false);

    expect(panel()).toBeNull();
  });

  it('draws the panel while the widget is shown', () => {
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([peerContext('peer-a')] as never);
    create();

    expect(panel()).not.toBeNull();
  });

  it('hides the widget on close', () => {
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([peerContext('peer-a')] as never);
    create();

    internals.close();
    fixture.detectChanges();

    expect(widgets.connectionQuality()).toBe(false);
    expect(panel()).toBeNull();
  });

  it('gives every connected peer a row', () => {
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([
      peerContext('peer-a'),
      peerContext('peer-b'),
    ] as never);
    create();

    expect(internals.links().map((link) => link.peerId)).toEqual(['peer-a', 'peer-b']);
  });

  it('stays open with nobody connected, and says nobody is', () => {
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([] as never);
    create();

    expect(internals.links()).toEqual([]);
    expect(panel()).not.toBeNull();
    expect(panel()!.textContent).toContain(TestBed.inject(TRANSLATE_FN)('feature.lobby.linkQuality.noPeers'));
  });

  it('heads the panel with the worst link', () => {
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([
      peerContext('peer-a'),
      peerContext('peer-b', { session: { ping: 800 } }),
    ] as never);
    create();

    expect(internals.worst()).toBe(PeerLinkQuality.Poor);
  });

  it('marks a link that goes through a relay', () => {
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([
      peerContext('peer-a', { session: { grade: PeerSessionGrade.LOW } }),
    ] as never);
    create();

    expect(internals.hasRelayedLink()).toBe(true);
    expect(internals.links()[0].isRelayed).toBe(true);
  });

  it('grades the link to the room server by how long its answers take, as down while it is being tried again', () => {
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([] as never);
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    const open = vi.spyOn(Network.instance, 'isAuthorityOpen', 'get').mockReturnValue(true);
    const roundTrip = vi.spyOn(Network.instance, 'roundTripMs', 'get').mockReturnValue(0);
    create();

    expect(internals.links().map((link) => [link.peerId, link.quality, link.ping])).toEqual([
      ['@authority', PeerLinkQuality.Unknown, 0],
    ]);
    expect(fixture.nativeElement.textContent).toContain('部屋のサーバー');

    roundTrip.mockReturnValue(230.4);
    objectChange.peerStatsVersion.update((v) => v + 1);
    fixture.detectChanges();
    expect(internals.links()[0]).toMatchObject({ quality: PeerLinkQuality.Fair, ping: 230 });
    expect(fixture.nativeElement.textContent).toContain('230ms');

    open.mockReturnValue(false);
    objectChange.networkVersion.update((v) => v + 1);
    expect(internals.worst()).toBe(PeerLinkQuality.Lost);
  });

  it('gives each of the others on a room server a row, graded by how long the server has not heard from them', () => {
    vi.useFakeTimers({ now: new Date('2026-11-07T12:00:00') });
    pageActivity.noteInput();
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([
      peerContext('peer-a'),
      peerContext('peer-b'),
    ] as never);
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    vi.spyOn(Network.instance, 'isAuthorityOpen', 'get').mockReturnValue(true);
    vi.spyOn(Network.instance, 'roundTripMs', 'get').mockReturnValue(40);
    vi.spyOn(Network.instance, 'askSeen').mockImplementation(() => undefined);
    const heardA = Date.now() - 5_000;
    vi.spyOn(Network.instance, 'seenAnsweredAt', 'get').mockReturnValue(Date.now());
    vi.spyOn(Network.instance, 'heardAt').mockImplementation((peerId) => (peerId === 'peer-a' ? heardA : null));
    create();

    expect(internals.links().map((link) => [link.peerId, link.quality])).toEqual([
      ['@authority', PeerLinkQuality.Good],
      ['peer-a', PeerLinkQuality.Good],
      ['peer-b', PeerLinkQuality.Unknown],
    ]);
    expect(fixture.nativeElement.textContent).toContain('11:59:55');
    expect(fixture.nativeElement.textContent).toContain('--:--:--');

    for (let waited = 0; waited < POOR_SILENCE_MS; waited += 15_000) {
      vi.advanceTimersByTime(15_000);
      pageActivity.noteInput();
    }
    fixture.detectChanges();
    expect(internals.links()[1]?.quality).toBe(PeerLinkQuality.Poor);
    expect(internals.worst()).toBe(PeerLinkQuality.Poor);
  });

  it('holds how the others are graded as the server last said while nobody looks and nothing is asked', () => {
    vi.useFakeTimers({ now: new Date('2026-11-07T12:00:00') });
    pageActivity.noteInput();
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([peerContext('peer-a')] as never);
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    vi.spyOn(Network.instance, 'isAuthorityOpen', 'get').mockReturnValue(true);
    vi.spyOn(Network.instance, 'askSeen').mockImplementation(() => undefined);
    const heardA = Date.now() - 5_000;
    vi.spyOn(Network.instance, 'seenAnsweredAt', 'get').mockReturnValue(Date.now());
    vi.spyOn(Network.instance, 'heardAt').mockReturnValue(heardA);
    create();

    vi.advanceTimersByTime(POOR_SILENCE_MS * 2);
    objectChange.peerStatsVersion.update((v) => v + 1);

    expect(internals.links()[1]?.quality).toBe(PeerLinkQuality.Good);
  });

  it('weighs the others as the server last said for a while after asking again, rather than every seat reading as gone', () => {
    vi.useFakeTimers({ now: new Date('2026-11-08T12:00:00') });
    pageActivity.noteInput();
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([peerContext('peer-a')] as never);
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    vi.spyOn(Network.instance, 'isAuthorityOpen', 'get').mockReturnValue(true);
    vi.spyOn(Network.instance, 'askSeen').mockImplementation(() => undefined);
    const answeredAt = Date.now() - 3_600_000;
    vi.spyOn(Network.instance, 'seenAnsweredAt', 'get').mockReturnValue(answeredAt);
    vi.spyOn(Network.instance, 'heardAt').mockReturnValue(answeredAt - 5_000);
    create();

    expect(internals.links()[1]?.quality).toBe(PeerLinkQuality.Good);
    for (let waited = 0; waited < RESUME_GRACE_MS + POOR_SILENCE_MS; waited += 10_000) {
      vi.advanceTimersByTime(10_000);
      pageActivity.noteInput();
    }
    objectChange.peerStatsVersion.update((v) => v + 1);
    expect(internals.links()[1]?.quality).toBe(PeerLinkQuality.Poor);
  });

  it('watches the links closely only while it is shown', () => {
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([] as never);
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    vi.spyOn(Network.instance, 'isAuthorityOpen', 'get').mockReturnValue(true);
    pageActivity.noteInput();
    const watch = vi.spyOn(Network.instance, 'watchLink');
    const ask = vi.spyOn(Network.instance, 'askSeen');
    create(false);
    expect(ask).not.toHaveBeenCalled();

    widgets.connectionQuality.set(true);
    fixture.detectChanges();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(watch).toHaveBeenLastCalledWith(true);

    widgets.connectionQuality.set(false);
    fixture.detectChanges();
    expect(watch).toHaveBeenLastCalledWith(false);
  });

  describe('the history of drops', () => {
    let drops: WritableSignal<readonly LinkDrop[]>;
    const at = (hours: number, minutes: number, seconds = 0) =>
      new Date(2026, 11, 2, hours, minutes, seconds).getTime();
    const section = (): HTMLElement | null => fixture.nativeElement.querySelector('[data-testid="link-drops"]');
    const rows = (): string[] =>
      [...fixture.nativeElement.querySelectorAll('[data-testid="link-drop-row"]')].map((row: Element) =>
        (row.textContent ?? '').replace('link_off', '').trim()
      );

    beforeEach(() => {
      drops = signal<readonly LinkDrop[]>([]);
      TestBed.overrideProvider(LinkDropHistoryService, { useValue: { drops } });
      vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([] as never);
      vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
      vi.spyOn(Network.instance, 'isAuthorityOpen', 'get').mockReturnValue(true);
      vi.spyOn(Network.instance, 'watchLink').mockImplementation(() => undefined);
      vi.spyOn(Network.instance, 'askSeen').mockImplementation(() => undefined);
    });

    it('adds nothing to the widget while none is recorded', () => {
      create();

      expect(section()).toBeNull();
      expect(panel()!.textContent).not.toContain('切断の履歴');
    });

    it('lists each drop recorded as when it began and how long it lasted, the newest first', () => {
      drops.set([
        { at: at(21, 5, 59), ms: 42_000 },
        { at: at(20, 58, 30), ms: 72_000 },
      ]);
      create();

      expect(section()!.textContent).toContain('切断の履歴');
      expect(rows()).toEqual(['21:05 から 42秒', '20:58 から 1分12秒']);

      drops.update((kept) => [{ at: at(23, 40), ms: 3_720_000 }, ...kept]);
      fixture.detectChanges();

      expect(rows()).toEqual(['23:40 から 1時間2分', '21:05 から 42秒', '20:58 から 1分12秒']);
    });
  });

  it('falls back to the head of the peer id when the name is unknown', () => {
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue([peerContext('abcdef123456')] as never);
    create();

    expect(internals.links()[0].name).toBe('abcdef');
  });

  it('recalculates when the statistics change', () => {
    const contexts = [peerContext('peer-a')];
    vi.spyOn(Network.instance, 'peerContexts', 'get').mockReturnValue(contexts as never);
    create();
    expect(internals.worst()).toBe(PeerLinkQuality.Good);

    contexts[0].session.ping = 900;
    objectChange.peerStatsVersion.update((v) => v + 1);

    expect(internals.worst()).toBe(PeerLinkQuality.Poor);
  });
});
