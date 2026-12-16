/** How much of the sound before the speech a piece takes in, in milliseconds: the voice is taken this late. */
export const VOICE_TAKE_LEAD_MS = 300;
/** The longest a piece runs, in milliseconds, before the next takes over while the speech goes on. */
export const VOICE_TAKE_LONGEST_MS = 30_000;
/** How many bits a second a voice is kept at: about 14 MB for an hour of speech. */
export const VOICE_TAKE_BITS_PER_SECOND = 32_000;

/** The files a voice may be kept in, the first this browser can record being used. */
const KEPT_TYPES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];

/** Whether this browser can take a voice down at all. */
export function canTakeVoices(): boolean {
  return typeof MediaRecorder !== 'undefined';
}

/**
 * The kind of file a voice is kept in: Opus in WebM or Ogg where this browser records them, or what
 * Safari records; empty to leave the choice to the browser.
 */
export function voiceTakeMimeType(isSupported: (type: string) => boolean = recorderSupports): string {
  return KEPT_TYPES.find((type) => isSupported(type)) ?? '';
}

function recorderSupports(type: string): boolean {
  return canTakeVoices() && typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type);
}

/** One piece of a voice taken down: when on the clock it was timed by its sound began and ended, and the file. */
export interface VoiceTakePiece {
  readonly startedAt: number;
  readonly endedAt: number;
  readonly blob: Blob;
}

/** Makes the recorder a piece is taken down with, from the delayed sound. */
export type VoiceRecorderMaker = (stream: MediaStream) => MediaRecorder;

const makeVoiceRecorder: VoiceRecorderMaker = (stream) => {
  const mimeType = voiceTakeMimeType();
  return new MediaRecorder(stream, {
    ...(mimeType ? { mimeType } : {}),
    audioBitsPerSecond: VOICE_TAKE_BITS_PER_SECOND,
  });
};

interface PieceUnderWay {
  readonly recorder: MediaRecorder;
  readonly startedAt: number;
  readonly chunks: Blob[];
}

/**
 * One voice taken down in pieces as it speaks. A piece starts as the voice begins to speak, taking
 * in a little of what came just before, since the voice reaches the recorder {@link VOICE_TAKE_LEAD_MS}
 * late; it ends once the voice has fallen quiet and the delay has caught up, and is cut where it runs
 * past {@link VOICE_TAKE_LONGEST_MS}, the next going on from there. Each piece is a file of its own,
 * handed on with when its sound began and ended on the clock it is told the time by.
 *
 * It keeps no time of its own: it is told, every so often, whether the voice speaks and what time it
 * is, as the call's ticking does. Where the browser cannot record, nothing is taken down.
 */
export class VoiceTake {
  private readonly delay: DelayNode;
  private readonly destination: MediaStreamAudioDestinationNode;
  private source: AudioNode | null = null;
  private piece: PieceUnderWay | null = null;
  private quietSince: number | null = null;
  private refused = false;
  private disposed = false;

  /**
   * @param context The context the voice plays in.
   * @param source Where the voice is taken from.
   * @param onPiece Handed each piece once its file is whole.
   * @param makeRecorder Makes the recorder of each piece.
   */
  constructor(
    context: AudioContext,
    source: AudioNode,
    private readonly onPiece: (piece: VoiceTakePiece) => void,
    private readonly makeRecorder: VoiceRecorderMaker = makeVoiceRecorder
  ) {
    this.delay = context.createDelay(1);
    this.delay.delayTime.value = VOICE_TAKE_LEAD_MS / 1000;
    this.destination = context.createMediaStreamDestination();
    this.destination.channelCount = 1;
    this.destination.channelCountMode = 'explicit';
    this.delay.connect(this.destination);
    this.useSource(source);
  }

  /** Takes the voice from another node from now on, as when the track it goes out on changes. */
  useSource(source: AudioNode): void {
    if (this.disposed || this.source === source) return;
    if (this.source) takeOff(this.source, this.delay);
    this.source = source;
    source.connect(this.delay);
  }

  /** Tells whether the voice speaks at a moment, in milliseconds on the clock pieces are timed by. */
  update(speaking: boolean, now: number): void {
    if (this.disposed) return;
    const heardAt = now - VOICE_TAKE_LEAD_MS;
    if (speaking) {
      this.quietSince = null;
      if (this.piece && heardAt - this.piece.startedAt >= VOICE_TAKE_LONGEST_MS) this.end(heardAt);
      if (!this.piece) this.begin(heardAt);
      return;
    }
    if (!this.piece) return;
    this.quietSince ??= now;
    if (heardAt >= this.quietSince) this.end(this.quietSince);
  }

  /** Ends the piece under way as things stand at a moment and lets the voice go; nothing is taken after. */
  dispose(now: number): void {
    if (this.disposed) return;
    const piece = this.piece;
    if (piece) this.end(Math.max(piece.startedAt, this.quietSince ?? now - VOICE_TAKE_LEAD_MS));
    this.disposed = true;
    if (this.source) takeOff(this.source, this.delay);
    this.source = null;
    this.delay.disconnect();
  }

  private begin(at: number): void {
    if (this.refused) return;
    const recorder = this.startRecorder();
    if (!recorder) {
      this.refused = true;
      return;
    }
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    this.piece = { recorder, startedAt: at, chunks };
  }

  private startRecorder(): MediaRecorder | null {
    try {
      const recorder = this.makeRecorder(this.destination.stream);
      recorder.start();
      return recorder;
    } catch {
      return null;
    }
  }

  private end(at: number): void {
    const piece = this.piece;
    this.piece = null;
    this.quietSince = null;
    if (!piece) return;
    const { recorder, startedAt, chunks } = piece;
    recorder.onstop = () => {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      if (chunks.length < 1) return;
      const type = recorder.mimeType || chunks[0].type;
      this.onPiece({ startedAt, endedAt: Math.max(startedAt, at), blob: new Blob(chunks, { type }) });
    };
    stopRecorder(recorder);
  }
}

function stopRecorder(recorder: MediaRecorder): void {
  try {
    if (recorder.state !== 'inactive') recorder.stop();
  } catch {
    recorder.onstop = null;
  }
}

/** Takes a node off a source that may have let go of everything already. */
function takeOff(source: AudioNode, node: AudioNode): void {
  try {
    source.disconnect(node);
  } catch {
    return;
  }
}
