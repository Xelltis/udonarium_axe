import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { Network } from '@axe/core/network/network';
import { localDispatch, VOICE_CHANGED } from '@axe/core/network/network-messaging';
import { SERVER_FEATURE_VERSIONS } from '@axe/core/network/server/protocol-versions';
import { PROTOCOL_VERSION } from '@axe/core/network/server/server-protocol';
import { Transport } from '@axe/core/network/transport';

describe('ServerFeaturesService', () => {
  let version: number | null;
  let transport: Transport;
  let carriesVoice: boolean;
  let service: ServerFeaturesService;

  beforeEach(() => {
    version = null;
    transport = 'skyway';
    carriesVoice = false;
    vi.spyOn(Network, 'serverProtocolVersion', 'get').mockImplementation(() => version);
    vi.spyOn(Network, 'carriesVoice', 'get').mockImplementation(() => carriesVoice);
    vi.spyOn(Network, 'transport', 'get').mockImplementation(() => transport);
    TestBed.configureTestingModule({});
    service = TestBed.inject(ServerFeaturesService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('offers every feature with no room server, and says no server is behind', () => {
    expect(service.protocolVersion()).toBeNull();
    for (const feature of Object.keys(SERVER_FEATURE_VERSIONS) as (keyof typeof SERVER_FEATURE_VERSIONS)[]) {
      expect([feature, service.supports(feature)]).toEqual([feature, true]);
    }
    expect(service.behind()).toBe(false);
  });

  it('keeps a feature from the reader on a room server too old for it, and offers it once the seat is in at a version that takes it', () => {
    transport = 'server';
    const offered = computed(() => service.supports('characterHands'));
    expect(offered()).toBe(false);

    version = SERVER_FEATURE_VERSIONS.characterHands - 1;
    localDispatch('OPEN_NETWORK', { peerId: 'my-seat' });
    expect(service.protocolVersion()).toBe(SERVER_FEATURE_VERSIONS.characterHands - 1);
    expect(offered()).toBe(false);

    version = SERVER_FEATURE_VERSIONS.characterHands;
    localDispatch('PEER_RECONNECT', { peerId: 'my-seat', state: 'recovered' });
    expect(offered()).toBe(true);
  });

  it('keeps both hand features from the reader on a room server of the version this client speaks now', () => {
    transport = 'server';
    version = PROTOCOL_VERSION;
    localDispatch('CONNECT_PEER', { peerId: '@authority' });

    expect(service.supports('handFaceUpDraw')).toBe(PROTOCOL_VERSION >= SERVER_FEATURE_VERSIONS.handFaceUpDraw);
    expect(service.supports('characterHands')).toBe(PROTOCOL_VERSION >= SERVER_FEATURE_VERSIONS.characterHands);
  });

  it('says the server is behind only while it let the seat in at a version older than the newest', () => {
    version = PROTOCOL_VERSION - 1;
    localDispatch('OPEN_NETWORK', { peerId: 'my-seat' });
    expect(service.behind()).toBe(true);

    version = PROTOCOL_VERSION;
    localDispatch('PEER_RECONNECT', { peerId: 'my-seat', state: 'recovered' });
    expect(service.behind()).toBe(false);

    version = null;
    localDispatch('CLOSE_NETWORK', { peerId: 'my-seat' });
    expect(service.behind()).toBe(false);
  });

  it('reads the version again on each word of the link, and on nothing else', () => {
    version = PROTOCOL_VERSION;
    localDispatch('FIRST_SYNC_SETTLED', {});
    expect(service.protocolVersion()).toBeNull();

    for (const eventName of ['CONNECT_PEER', 'DISCONNECT_PEER', 'NETWORK_ERROR']) {
      version = version === PROTOCOL_VERSION ? PROTOCOL_VERSION - 1 : PROTOCOL_VERSION;
      localDispatch(eventName, { peerId: 'someone' });
      expect([eventName, service.protocolVersion()]).toEqual([eventName, version]);
    }
  });

  it('reads whether the room carries the voice call on each word of the link and as its admin changes it', () => {
    expect(service.carriesVoice()).toBe(false);
    carriesVoice = true;
    localDispatch('FIRST_SYNC_SETTLED', {});
    expect(service.carriesVoice()).toBe(false);

    localDispatch('OPEN_NETWORK', { peerId: 'my-seat' });
    expect(service.carriesVoice()).toBe(true);

    carriesVoice = false;
    localDispatch(VOICE_CHANGED, true);
    expect(service.carriesVoice()).toBe(false);

    carriesVoice = true;
    localDispatch(VOICE_CHANGED, false);
    expect(service.carriesVoice()).toBe(true);

    carriesVoice = false;
    localDispatch('CLOSE_NETWORK', { peerId: 'my-seat' });
    expect(service.carriesVoice()).toBe(false);
  });
});
