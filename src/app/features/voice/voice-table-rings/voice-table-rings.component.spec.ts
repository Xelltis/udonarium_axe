import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { TABLE_SCREEN } from '@axe/application/tabletop/table-screen';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { VoiceTableRingsComponent } from '@axe/features/voice/voice-table-rings/voice-table-rings.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('VoiceTableRingsComponent', () => {
  let fixture: ComponentFixture<VoiceTableRingsComponent>;
  let speaking: ReturnType<typeof signal<ReadonlySet<string>>>;
  let hidden: Set<string>;

  function seat(peerId: string, character: string): PeerCursor {
    const cursor = new PeerCursor();
    cursor.peerId = peerId;
    cursor.name = peerId;
    cursor.voice = 'on';
    cursor.voiceCharacter = character;
    cursor.initialize();
    return cursor;
  }

  function piece(name: string, size = 1): GameCharacter {
    const character = GameCharacter.create(name, size, '');
    character.setLocation('table');
    return character;
  }

  function rings(): HTMLElement[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-testid="voice-table-ring"]'),
    ];
  }

  beforeEach(async () => {
    speaking = signal<ReadonlySet<string>>(new Set());
    hidden = new Set();
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: VoiceCallService, useValue: { speaking } },
        {
          provide: TABLE_SCREEN,
          useValue: {
            version: signal(0),
            screenOf: signal((x: number, y: number) => ({ x, y, scale: 1 })),
            screenMatrixOf: signal(null),
          },
        },
      ],
    });
    PeerCursor.createMyCursor();
    vi.spyOn(TestBed.inject(PiecePlaceService), 'standingCentreOf').mockImplementation((thing) => ({
      x: thing === undefined ? 0 : 100,
      y: 200,
      z: 0,
    }));
    vi.spyOn(TestBed.inject(VisionService), 'isTokenVisible').mockImplementation(
      (character) => !hidden.has(character.identifier)
    );
    fixture = TestBed.createComponent(VoiceTableRingsComponent);
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('rings the piece a seat speaks as while the seat is heard speaking, and no other', async () => {
    const hero = piece('勇者');
    seat('neko', hero.identifier);
    seat('kitsune', piece('魔法使い').identifier);
    expect(rings()).toEqual([]);

    speaking.set(new Set(['neko']));
    await fixture.whenStable();

    expect(rings().map((ring) => ring.dataset['piece'])).toEqual([hero.identifier]);
  });

  it('lays the ring flat round the piece’s feet, wider than the piece', async () => {
    const hero = piece('勇者', 2);
    seat('neko', hero.identifier);
    speaking.set(new Set(['neko']));
    await fixture.whenStable();

    const [ring] = rings();
    const width = parseFloat(ring.style.width);
    expect(width).toBeGreaterThan(2 * 50);
    expect(ring.style.transform).toMatch(/^matrix3d\(/);
  });

  it('rings no piece this reader cannot see, none off the table and none for a seat speaking as itself', async () => {
    const unseen = piece('隠れ身');
    hidden.add(unseen.identifier);
    const away = piece('控え');
    away.setLocation('graveyard');
    seat('neko', unseen.identifier);
    seat('kitsune', away.identifier);
    seat('mikan', '');

    speaking.set(new Set(['neko', 'kitsune', 'mikan']));
    await fixture.whenStable();

    expect(rings()).toEqual([]);
  });

  it('rings a piece two seats speak as once', async () => {
    const hero = piece('勇者');
    seat('neko', hero.identifier);
    seat('kitsune', hero.identifier);

    speaking.set(new Set(['neko', 'kitsune']));
    await fixture.whenStable();

    expect(rings()).toHaveLength(1);
  });
});
