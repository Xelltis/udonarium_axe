import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { VoiceRosterService } from '@axe/application/voice/voice-roster.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

describe('VoiceRosterService', () => {
  let roster: VoiceRosterService;

  function seat(peerId: string, voice: string, role: PeerRole = PeerRole.Player): PeerCursor {
    const cursor = new PeerCursor();
    cursor.peerId = peerId;
    cursor.userId = `user-${peerId}`;
    cursor.name = peerId;
    cursor.role = role;
    cursor.voice = voice;
    cursor.initialize();
    return cursor;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.name = 'わたし';
    roster = TestBed.inject(VoiceRosterService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('lists the seats in the call, the game master first, and none out of it', () => {
    seat('neko', 'on');
    seat('kitsune', '');
    seat('gm', 'off', PeerRole.GameMaster);
    seat('mikan', 'listen', PeerRole.Guest);

    expect(roster.members().map((member) => [member.name, member.seat, member.role])).toEqual([
      ['gm', 'off', 'gm'],
      ['neko', 'on', 'pl'],
      ['mikan', 'listen', 'guest'],
    ]);
  });

  it("tells this reader's own seat apart", () => {
    PeerCursor.myCursor.voice = 'on';
    seat('neko', 'on');

    expect(roster.members().map((member) => [member.name, member.mine])).toEqual([
      ['わたし', true],
      ['neko', false],
    ]);
  });

  it('lists the seats keeping the voices in their recording, in the call or not', () => {
    seat('gm', '', PeerRole.GameMaster).voiceRecording = true;
    seat('neko', 'on');

    expect(roster.recorders()).toEqual(['gm']);
    expect(roster.members().map((member) => member.recording)).toEqual([false]);
  });

  it('tells the character each seat speaks as in the chat', () => {
    seat('neko', 'on').voiceCharacter = 'hero';
    seat('kitsune', 'on');

    expect(roster.members().map((member) => [member.name, member.character])).toEqual([
      ['neko', 'hero'],
      ['kitsune', ''],
    ]);
  });

  it('follows the seats as they join and leave the call', async () => {
    const members = TestBed.runInInjectionContext(() => computed(() => roster.members().length));
    const neko = seat('neko', '');
    expect(members()).toBe(0);

    neko.voice = 'on';
    await settle();
    expect(members()).toBe(1);

    ObjectStore.instance.remove(neko);
    await settle();
    expect(members()).toBe(0);
  });
});
