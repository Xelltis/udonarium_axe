import { TestBed } from '@angular/core/testing';
import { AdventureMusicService, RUN_MUSIC_DECK } from '@axe/application/adventure/adventure-music.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { BATTLE_TUNES, BOSS_TUNES, FLOOR_TUNES, LAST_BOSS_TUNE } from '@axe/domain/adventure/run-music';
import { DEFAULT_DJ_SETTINGS } from '@axe/domain/media/dj-settings';
import { Jukebox } from '@axe/domain/media/jukebox';
import { Config } from '@axe/domain/peer/config';
import type { DeckTune } from '@axe/infrastructure/media/run-music-deck';
import { ADVENTURE_PROVIDERS, littleFloor } from '@axe/testing/adventure-room';

describe('AdventureMusicService', () => {
  let store: ObjectStore;
  let played: (DeckTune | null)[];
  let retried: number;
  let disposed: number;

  /** What the deck was asked for last, once the changes made have been told. */
  const heard = async (): Promise<string | null> => {
    await told();
    return played.at(-1)?.url ?? null;
  };
  const told = async (): Promise<void> => {
    await new Promise((done) => setTimeout(done, 0));
    TestBed.tick();
  };

  beforeEach(() => {
    played = [];
    retried = 0;
    disposed = 0;
    TestBed.configureTestingModule({
      providers: [
        ...ADVENTURE_PROVIDERS,
        {
          provide: RUN_MUSIC_DECK,
          useValue: {
            play: (tune: DeckTune | null) => played.push(tune),
            retry: () => (retried++, false),
            dispose: () => disposed++,
          },
        },
      ],
    });
    store = TestBed.inject(ObjectStore);
  });

  afterEach(() => {
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  it("plays the floor's music, then the fight's, and the floor's again once the fight is over", async () => {
    const { run } = littleFloor(['a..G']);
    TestBed.inject(AdventureMusicService);
    expect(await heard()).toBe(FLOOR_TUNES[0].url);
    expect(played.at(-1)?.holds).toBe(true);
    run.xp = 50;
    await told();
    expect(played).toHaveLength(1);

    run.fight = JSON.stringify({ bands: ['G'], order: ['a', 'g'] });
    expect(await heard()).toBe(BATTLE_TUNES.cathedral.url);
    expect(played.at(-1)?.holds).toBe(false);

    run.fight = '';
    expect(await heard()).toBe(FLOOR_TUNES[0].url);
    expect(played.map((tune) => tune?.url)).toEqual([
      FLOOR_TUNES[0].url,
      BATTLE_TUNES.cathedral.url,
      FLOOR_TUNES[0].url,
    ]);
  });

  it('plays the music of the floor the party has gone down to, and of the band keeping it', async () => {
    const { run } = littleFloor(['a..G']);
    TestBed.inject(AdventureMusicService);
    run.floor = 10;
    expect(await heard()).toBe(FLOOR_TUNES[9].url);
    run.bands = JSON.stringify([{ id: 'G', room: 0, mood: 'guard', boss: true, pieces: ['g'] }]);
    run.fight = JSON.stringify({ bands: ['G'], order: ['a', 'g'] });
    expect(await heard()).toBe(BOSS_TUNES.caverns.url);
    run.floor = 16;
    expect(await heard()).toBe(LAST_BOSS_TUNE.url);
  });

  it("gives way to the room's jukebox for as long as it sounds, a jingle over nothing too", async () => {
    littleFloor(['a..G']);
    const jukebox = new Jukebox('Jukebox');
    jukebox.initialize();
    TestBed.inject(AdventureMusicService);
    expect(await heard()).toBe(FLOOR_TUNES[0].url);

    jukebox.audioIdentifier = 'a song';
    jukebox.isPlaying = true;
    expect(await heard()).toBeNull();
    jukebox.isPlaying = false;
    expect(await heard()).toBe(FLOOR_TUNES[0].url);

    jukebox.audioIdentifier = '';
    jukebox.jingleAudioIdentifier = 'a fanfare';
    jukebox.jingleOver = '';
    expect(await heard()).toBeNull();
    jukebox.jingleAudioIdentifier = '';
    expect(await heard()).toBe(FLOOR_TUNES[0].url);
  });

  it('falls silent once the whole party has fallen, and once the adventure is gone', async () => {
    const { run } = littleFloor(['a..G']);
    TestBed.inject(AdventureMusicService);
    expect(await heard()).toBe(FLOOR_TUNES[0].url);
    run.over = 'lost';
    expect(await heard()).toBeNull();
    run.over = 'won';
    expect(await heard()).toBe(FLOOR_TUNES[0].url);
    run.destroy();
    expect(await heard()).toBeNull();
  });

  it("brings its music to the loudness of the room's other music while the room levels its sounds", async () => {
    littleFloor(['a..G']);
    const config = new Config('Config');
    config.initialize();
    TestBed.inject(AdventureMusicService);
    await told();
    const levelled = played.at(-1)!.level;
    expect(levelled).toBeCloseTo(Math.pow(10, (-16 - FLOOR_TUNES[0].lufs) / 20), 6);

    config.djSettings = { ...DEFAULT_DJ_SETTINGS, autoLevel: false };
    await told();
    expect(played.at(-1)).toMatchObject({ url: FLOOR_TUNES[0].url, level: 1 });
    expect(played).toHaveLength(2);
  });

  it('asks the deck to start what a browser held back at each gesture, and lets it go as it is let go of', async () => {
    littleFloor(['a..G']);
    TestBed.inject(AdventureMusicService);
    await told();
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
    expect(retried).toBe(2);

    TestBed.resetTestingModule();
    expect(disposed).toBe(1);
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(retried).toBe(2);
  });
});
