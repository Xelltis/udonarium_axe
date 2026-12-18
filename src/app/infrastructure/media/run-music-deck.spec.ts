import { AudioFile } from '@axe/core/storage/audio-file';
import { VolumeType } from '@axe/core/storage/audio-output';
import { type DeckPlayer, type DeckTune, RunMusicDeck } from '@axe/infrastructure/media/run-music-deck';
import { describe, expect, it } from 'vitest';

class FakePlayer implements DeckPlayer {
  volumeType = VolumeType.SE;
  followsLoopPoints = true;
  loop = false;
  trim = 0;
  fader = 1;
  currentTime = 0;
  isAwaitingGesture = false;
  readonly played: string[] = [];
  readonly files: AudioFile[] = [];
  readonly seeks: number[] = [];
  readonly glides: number[] = [];
  readonly fades: { readonly target: number; readonly ms: number; readonly done: () => void }[] = [];
  stops = 0;

  play(audio?: AudioFile): void {
    this.played.push(audio?.url ?? '');
    if (audio) this.files.push(audio);
  }
  seekTo(time: number): void {
    this.seeks.push(time);
  }
  stop(): void {
    this.stops++;
  }
  glideTrim(trim: number): void {
    this.glides.push(trim);
  }
  fadeVolumeTo(target: number, ms: number): Promise<void> {
    return new Promise((done) => this.fades.push({ target, ms, done }));
  }
  /** Brings the latest fade to its end. */
  async fadeDone(): Promise<void> {
    this.fades.at(-1)?.done();
    await Promise.resolve();
    await Promise.resolve();
  }
}

const FLOOR: DeckTune = { url: './assets/sounds/dungeon/floor-01.m4a', level: 0.7, holds: true };
const NEXT_FLOOR: DeckTune = { url: './assets/sounds/dungeon/floor-02.m4a', level: 0.8, holds: true };
const BATTLE: DeckTune = { url: './assets/sounds/dungeon/battle-cathedral.m4a', level: 0.75, holds: false };

const deckWith = () => {
  const players: FakePlayer[] = [];
  const deck = new RunMusicDeck(() => {
    const player = new FakePlayer();
    players.push(player);
    return player;
  });
  return { deck, players };
};

describe('RunMusicDeck', () => {
  it('plays a piece as music, round and round, fading in at its level', () => {
    const { deck, players } = deckWith();
    deck.play(FLOOR);
    const [player] = players;
    expect(player.played).toEqual([FLOOR.url]);
    expect(player).toMatchObject({
      volumeType: VolumeType.MASTER,
      followsLoopPoints: false,
      loop: true,
      trim: 0.7,
      fader: 0,
    });
    expect(player.fades.map(({ target, ms }) => [target, ms])).toEqual([[1, RunMusicDeck.FADE_IN_MS]]);
    expect(player.seeks).toEqual([]);
    expect(deck.tune).toBe(FLOOR);
  });

  it('lets the piece playing go on when asked for again, gliding to a new level', () => {
    const { deck, players } = deckWith();
    deck.play(FLOOR);
    deck.play(FLOOR);
    deck.play({ ...FLOOR, level: 0.5 });
    expect(players).toHaveLength(1);
    expect(players[0].played).toHaveLength(1);
    expect(players[0].glides).toEqual([0.5]);
  });

  it('fades one piece out as the next comes in, and plays a piece that held on from where it was left off', async () => {
    const { deck, players } = deckWith();
    deck.play(FLOOR);
    const [floor] = players;
    floor.currentTime = 42;
    deck.play(BATTLE);
    const [, battle] = players;
    expect(floor.fades.at(-1)).toMatchObject({ target: 0, ms: RunMusicDeck.FADE_OUT_MS });
    expect(floor.stops).toBe(0);
    expect(battle.played).toEqual([BATTLE.url]);
    await floor.fadeDone();
    expect(floor.stops).toBe(1);

    deck.play(FLOOR);
    expect(players).toHaveLength(2);
    expect(floor.played).toEqual([FLOOR.url, FLOOR.url]);
    expect(floor.seeks).toEqual([42]);
    expect(battle.fades.at(-1)).toMatchObject({ target: 0 });
  });

  it("plays a fight's piece from its top each time", async () => {
    const { deck, players } = deckWith();
    deck.play(BATTLE);
    const [battle] = players;
    battle.currentTime = 30;
    deck.play(FLOOR);
    await battle.fadeDone();
    deck.play(BATTLE);
    expect(battle.played).toEqual([BATTLE.url, BATTLE.url]);
    expect(battle.seeks).toEqual([]);
  });

  it('remembers where only the last piece that held was left off', async () => {
    const { deck, players } = deckWith();
    deck.play(FLOOR);
    const [first] = players;
    first.currentTime = 10;
    deck.play(NEXT_FLOOR);
    await first.fadeDone();
    const [, second] = players;
    second.currentTime = 20;
    deck.play(null);
    await second.fadeDone();
    deck.play(FLOOR);
    expect(players.flatMap(({ seeks }) => seeks)).toEqual([]);
  });

  it('brings a piece still fading out back from where it got to, and lets that fade out end nothing', async () => {
    const { deck, players } = deckWith();
    deck.play(FLOOR);
    const [floor] = players;
    deck.play(null);
    expect(deck.tune).toBeNull();
    const fadingOut = floor.fades.at(-1)!;
    deck.play({ ...FLOOR, level: 0.6 });
    expect(floor.played).toHaveLength(1);
    expect(floor.glides).toEqual([0.6]);
    expect(floor.fades.at(-1)).toMatchObject({ target: 1, ms: RunMusicDeck.FADE_IN_MS });
    fadingOut.done();
    await Promise.resolve();
    await Promise.resolve();
    expect(floor.stops).toBe(0);
    expect(deck.tune?.url).toBe(FLOOR.url);
  });

  it('starts again the piece a browser would not start before the user touched the page, and nothing else', () => {
    const { deck, players } = deckWith();
    expect(deck.retry()).toBe(false);
    deck.play(BATTLE);
    const [battle] = players;
    expect(deck.retry()).toBe(false);
    battle.isAwaitingGesture = true;
    expect(deck.retry()).toBe(true);
    expect(battle.played).toEqual([BATTLE.url, BATTLE.url]);
  });

  it('plays every piece from the same file each time, so its cached copy is found again', async () => {
    const { deck, players } = deckWith();
    deck.play(BATTLE);
    deck.play(FLOOR);
    await players[0].fadeDone();
    deck.play(BATTLE);
    const [first, again] = players[0].files;
    expect(again).toBe(first);
    expect(first).toMatchObject({ url: BATTLE.url, identifier: BATTLE.url });
  });

  it('stops every player at once as it is let go of', async () => {
    const { deck, players } = deckWith();
    deck.play(FLOOR);
    deck.play(BATTLE);
    await players[0].fadeDone();
    deck.play(NEXT_FLOOR);
    deck.dispose();
    expect(players.map(({ stops }) => stops)).toEqual([2, 1]);
    expect(deck.tune).toBeNull();
  });
});
