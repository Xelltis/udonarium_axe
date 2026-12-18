import { AudioFile } from '@axe/core/storage/audio-file';
import { VolumeType } from '@axe/core/storage/audio-output';
import { AudioPlayer } from '@axe/core/storage/audio-player';

/** As much of a player as the deck plays through. */
export type DeckPlayer = Pick<
  AudioPlayer,
  | 'volumeType'
  | 'followsLoopPoints'
  | 'loop'
  | 'trim'
  | 'fader'
  | 'currentTime'
  | 'isAwaitingGesture'
  | 'play'
  | 'seekTo'
  | 'stop'
  | 'fadeVolumeTo'
  | 'glideTrim'
>;

/** A piece of music for the deck to play, going round and round until another is asked for. */
export interface DeckTune {
  /** Where it is served from, which also tells one piece from another. */
  readonly url: string;
  /** The factor it is played at. */
  readonly level: number;
  /** Whether it is held where it was left off, to go on from there when it is asked for again. */
  readonly holds: boolean;
}

interface Sounding {
  readonly player: DeckPlayer;
  tune: DeckTune;
  /** Where it started from. */
  readonly from: number;
}

/**
 * The music of an adventure as this seat hears it, apart from the room's jukebox: one piece at a time
 * through the music's channel, so this seat's own volume for music, the room's effects and the ducking
 * all come into it. A piece fades in as the one before fades out, and one that holds goes on from where
 * it was left off the next time it is asked for, the last of them that held being remembered.
 */
export class RunMusicDeck {
  static readonly FADE_IN_MS = 1500;
  static readonly FADE_OUT_MS = 1000;
  /** How long a piece already playing takes to come to a new level. */
  static readonly LEVEL_GLIDE_S = 1.5;

  private sounding: Sounding | null = null;
  /** The players fading out, each with the piece it played and the count it was let go at. */
  private readonly leaving = new Map<DeckPlayer, { readonly tune: DeckTune; readonly count: number }>();
  private leaves = 0;
  /**
   * Players that have stopped, kept to play later pieces with: each holds a media element and its
   * audio nodes, which the page keeps for as long as its audio context lives.
   */
  private readonly spare: DeckPlayer[] = [];
  /** Where the last piece that holds was left off. */
  private held: { readonly url: string; readonly at: number } | null = null;
  private readonly files = new Map<string, AudioFile>();

  constructor(private readonly newPlayer: () => DeckPlayer = () => new AudioPlayer()) {}

  /** The piece playing, or the one asked for that a browser has not let start yet; null while none is. */
  get tune(): DeckTune | null {
    return this.sounding?.tune ?? null;
  }

  /**
   * Plays a piece, or none: the one playing goes on, coming to a new level should it be asked for at
   * one; one still fading out comes back from where it got to; and anything else starts, from where it
   * was left off for the last piece that held, and from its top otherwise.
   */
  play(tune: DeckTune | null): void {
    const now = this.sounding;
    if (now && tune && now.tune.url === tune.url) {
      if (now.tune.level !== tune.level) now.player.glideTrim(tune.level, RunMusicDeck.LEVEL_GLIDE_S);
      now.tune = tune;
      return;
    }
    if (now) this.letGo(now);
    this.sounding = null;
    if (!tune) return;
    const back = [...this.leaving].find(([, leaving]) => leaving.tune.url === tune.url)?.[0];
    if (back) {
      this.leaving.delete(back);
      back.glideTrim(tune.level, RunMusicDeck.LEVEL_GLIDE_S);
      void back.fadeVolumeTo(1, RunMusicDeck.FADE_IN_MS);
      this.sounding = { player: back, tune, from: back.currentTime };
      return;
    }
    const from = tune.holds && this.held?.url === tune.url ? this.held.at : 0;
    this.start(this.spare.pop() ?? this.newPlayer(), tune, from);
  }

  /**
   * Starts again the piece a browser refused to start before the user had touched the page, from where
   * it was to start; whether there was one to.
   */
  retry(): boolean {
    const now = this.sounding;
    if (!now?.player.isAwaitingGesture) return false;
    this.start(now.player, now.tune, now.from);
    return true;
  }

  /** Stops every player at once, and lets go of them all. */
  dispose(): void {
    const players = [this.sounding?.player, ...this.leaving.keys(), ...this.spare];
    this.sounding = null;
    this.leaving.clear();
    this.spare.length = 0;
    for (const player of players) player?.stop();
  }

  private start(player: DeckPlayer, tune: DeckTune, from: number): void {
    player.volumeType = VolumeType.MASTER;
    player.followsLoopPoints = false;
    player.loop = true;
    player.trim = tune.level;
    player.fader = 0;
    player.play(this.fileOf(tune.url));
    if (from > 0) player.seekTo(from);
    void player.fadeVolumeTo(1, RunMusicDeck.FADE_IN_MS);
    this.sounding = { player, tune, from };
  }

  /** Fades a piece out, then stops its player and keeps it spare, remembering where it got to for one that holds. */
  private letGo({ player, tune }: Sounding): void {
    const count = ++this.leaves;
    this.leaving.set(player, { tune, count });
    void player.fadeVolumeTo(0, RunMusicDeck.FADE_OUT_MS).then(() => {
      if (this.leaving.get(player)?.count !== count) return;
      this.leaving.delete(player);
      if (tune.holds) this.held = { url: tune.url, at: player.currentTime };
      player.stop();
      this.spare.push(player);
    });
  }

  /** The file a piece is played from, made the first time it is asked for and kept, so its cached copy is found again. */
  private fileOf(url: string): AudioFile {
    const known = this.files.get(url);
    if (known) return known;
    const file = AudioFile.create(url);
    this.files.set(url, file);
    return file;
  }
}
