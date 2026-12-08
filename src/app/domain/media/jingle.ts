/**
 * A jingle: a short piece the room plays once over its music, which is held where it stood while the
 * jingle sounds and goes on from there once it is over.
 *
 * The music is held as a pause holds it, the track and the place in it kept on the jukebox, so where
 * it comes back to is that place in seconds, not a time of day, and no peer's clock comes into it.
 */
export interface Jingle {
  /** The sound played once, by identifier. */
  readonly identifier: string;
  /** How many jingles the room had played when this one came in, telling it from the one before. */
  readonly count: number;
  /** The room's track held under the jingle, by identifier: empty when the room held none. */
  readonly over: string;
  /** Whether the held track was playing as the jingle came in, and so goes on when it is over. */
  readonly resumes: boolean;
}

/**
 * What the jukebox holds that a jingle is read from: the room's track, whether it plays, and the four
 * fields a jingle is kept in. An older version knows nothing of the four and sends none of them, or
 * sends back the ones it was sent as they were.
 */
export interface JingleFields {
  readonly audioIdentifier: string;
  readonly isPlaying: boolean;
  readonly jingleAudioIdentifier?: string;
  readonly jingleCount?: number;
  readonly jingleOver?: string;
  readonly jingleResumes?: boolean;
}

/** What one peer does as the jingle it is to hear changes: starts the new one, cuts the one sounding, or carries on. */
export type JingleCue = 'start' | 'stop' | 'keep';

/**
 * The jingle sounding over the room's music, or null for none.
 *
 * A jingle lasts only while the music it came in over stays held: once any track plays, or the held
 * track is changed for another or let go, it is over, whoever did that. An older version that plays
 * or stops the music knows nothing of jingles and sends the fields back as it was sent them, which
 * this reads as over all the same.
 */
export function liveJingle(fields: JingleFields): Jingle | null {
  const identifier = textOf(fields.jingleAudioIdentifier);
  if (!identifier || fields.isPlaying === true) return null;
  const over = textOf(fields.jingleOver);
  if (over !== textOf(fields.audioIdentifier)) return null;
  return {
    identifier,
    count: countOf(fields.jingleCount),
    over,
    resumes: over !== '' && fields.jingleResumes === true,
  };
}

/**
 * The jingle sounding in a jukebox's fields as they were sent, each read by its name, as a recording
 * keeps them; null for none, as `liveJingle` reads it.
 */
export function liveJingleIn(read: (name: keyof JingleFields) => unknown): Jingle | null {
  return liveJingle({
    audioIdentifier: textOf(read('audioIdentifier')),
    isPlaying: read('isPlaying') === true,
    jingleAudioIdentifier: textOf(read('jingleAudioIdentifier')),
    jingleCount: Number(read('jingleCount')),
    jingleOver: textOf(read('jingleOver')),
    jingleResumes: read('jingleResumes') === true,
  });
}

/**
 * The jingle a sound starts, played as one over the room's music as it stands: counted on from the
 * last, over the track the room holds, and going on with it afterwards where it was playing.
 *
 * Played over a jingle still sounding, it takes that one's place and leaves the music to come back
 * as that one would have, so another jingle never moves where the music comes back to.
 */
export function jingleOver(fields: JingleFields, identifier: string): Jingle {
  const sounding = liveJingle(fields);
  const over = textOf(fields.audioIdentifier);
  return {
    identifier,
    count: countOf(fields.jingleCount) + 1,
    over,
    resumes: over !== '' && (fields.isPlaying === true || sounding?.resumes === true),
  };
}

/**
 * What a peer does as the jingle it is to hear goes from one to another: a new one starts, one that
 * is over is cut, and one that is still the same carries on.
 *
 * One this peer has already heard to its end, or seen cut, is never started again, so a jingle sent
 * back as it was, as a room server sends back what a guest wrote, or as an older version sends back
 * the fields it does not know, is not heard twice.
 */
export function jingleCue(before: Jingle | null, after: Jingle | null, heard: Jingle | null): JingleCue {
  if (after && !sameJingle(after, before)) {
    if (!sameJingle(after, heard)) return 'start';
    return before ? 'stop' : 'keep';
  }
  if (!after && before) return 'stop';
  return 'keep';
}

/** Whether two jingles are one and the same: the same sound, played as the same one of the room's jingles. */
export function sameJingle(a: Jingle | null, b: Jingle | null): boolean {
  return a !== null && b !== null && a.count === b.count && a.identifier === b.identifier;
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function countOf(value: unknown): number {
  const count = Number(value);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}
