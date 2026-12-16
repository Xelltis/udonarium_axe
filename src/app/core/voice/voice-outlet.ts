import { PLAIN_CHAIN, sameChain, type VoiceChainPlan } from '@axe/core/voice/voice-chain-plan';

/** How long the voice heard back takes to come in or go, in seconds, so it never clicks. */
const MONITOR_GLIDE_S = 0.03;

/** The chain of effects between a sound's way in and its way out, as `VoiceEffectChain` is. */
export interface VoiceChain {
  apply(plan: VoiceChainPlan): Promise<void>;
  dispose(): void;
}

/** Makes a chain of effects from a sound's way in to its way out. */
export type VoiceChainMaker = (context: AudioContext, input: AudioNode, output: AudioNode) => VoiceChain;

/** Loads the chain of effects only when a voice is first changed or heard back, keeping it out of the call's own code. */
export const loadVoiceChain = async (): Promise<VoiceChainMaker> => {
  const { VoiceEffectChain } = await import('@axe/core/voice/voice-effect-chain');
  return (context, input, output) => new VoiceEffectChain(context, input, output);
};

interface Processed {
  readonly chain: VoiceChain;
  readonly tail: GainNode;
  readonly monitor: GainNode;
  readonly track: MediaStreamTrack;
}

/**
 * A microphone's voice on its way out: the track to send, with the effects chosen done to it, and the
 * same voice heard back on this reader's own speakers where asked.
 *
 * The voice as it is goes out as a copy of the microphone's own track, through nothing and no later
 * than it comes. Any other voice goes out of the chain of effects as a track of its own, which takes
 * the copy's place only once it sounds, so the voice is never cut off on the way; the caller sends
 * the track again where it changes. Heard back, the voice comes through the same chain as it goes
 * out, even as it is, to the speakers or to the node given in their place.
 */
export class VoiceOutlet {
  private readonly direct: MediaStreamTrack;
  private processed: Processed | null = null;
  private building: Promise<Processed | null> | null = null;
  private plan: VoiceChainPlan = PLAIN_CHAIN;
  private processing = false;
  private hearing = false;
  private sending = false;
  private turn = 0;
  private disposed = false;

  constructor(
    private readonly context: AudioContext,
    private readonly source: AudioNode,
    microphone: MediaStreamTrack,
    private readonly loadChain: () => Promise<VoiceChainMaker> = loadVoiceChain,
    private readonly speakers: AudioNode = context.destination
  ) {
    this.direct = microphone.clone();
    this.direct.enabled = false;
  }

  /** The track to send just now: the microphone's copy for the voice as it is, the chain's for any other. */
  get track(): MediaStreamTrack {
    return this.processing && this.processed ? this.processed.track : this.direct;
  }

  /** Turns the voice going out on or off, a track turned off being silent. */
  setSending(sending: boolean): void {
    this.sending = sending;
    this.direct.enabled = sending;
    if (this.processed) this.processed.track.enabled = sending;
  }

  /**
   * Does to the voice what the plan says, from the time it sounds. Resolves with whether the track to
   * send has changed, so the caller sends it in place of the old; false for a plan asked for before
   * the last one.
   */
  async apply(plan: VoiceChainPlan): Promise<boolean> {
    const before = this.track;
    const turn = ++this.turn;
    this.plan = plan;
    const plain = sameChain(plan, PLAIN_CHAIN);
    if (!plain || this.hearing) {
      const processed = await this.ensureProcessed();
      if (!processed || this.disposed || turn !== this.turn) return false;
      await processed.chain.apply(plan);
      if (this.disposed || turn !== this.turn) return false;
    }
    this.processing = !plain;
    if (!this.wantsChain()) this.dropProcessed();
    return this.track !== before;
  }

  /** Lets this reader hear their own voice as it goes out, or stops it. */
  async hear(hearing: boolean): Promise<void> {
    this.hearing = hearing;
    if (!hearing) {
      if (!this.wantsChain()) this.dropProcessed();
      else this.processed?.monitor.gain.setTargetAtTime(0, this.context.currentTime, MONITOR_GLIDE_S);
      return;
    }
    const processed = await this.ensureProcessed();
    if (!processed || this.disposed || !this.hearing) return;
    await processed.chain.apply(this.plan);
    if (this.disposed || !this.hearing || this.processed !== processed) return;
    processed.monitor.gain.setTargetAtTime(1, this.context.currentTime, MONITOR_GLIDE_S);
  }

  /** Lets every track and node go; nothing is sent or heard after. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.direct.stop();
    this.dropProcessed();
  }

  /** Whether the chain is needed, for the voice heard back or for the last plan asked for. */
  private wantsChain(): boolean {
    return this.hearing || !sameChain(this.plan, PLAIN_CHAIN);
  }

  private ensureProcessed(): Promise<Processed | null> {
    if (this.processed) return Promise.resolve(this.processed);
    this.building ??= this.loadChain().then(
      (makeChain) => {
        this.building = null;
        if (this.disposed || !this.wantsChain()) return null;
        this.processed = this.build(makeChain);
        return this.processed;
      },
      () => {
        this.building = null;
        return null;
      }
    );
    return this.building;
  }

  private build(makeChain: VoiceChainMaker): Processed {
    const context = this.context;
    const tail = context.createGain();
    const destination = context.createMediaStreamDestination();
    destination.channelCount = 1;
    destination.channelCountMode = 'explicit';
    tail.connect(destination);
    const monitor = context.createGain();
    monitor.gain.value = 0;
    tail.connect(monitor);
    monitor.connect(this.speakers);
    const track = destination.stream.getAudioTracks()[0];
    track.enabled = this.sending;
    return { chain: makeChain(context, this.source, tail), tail, monitor, track };
  }

  private dropProcessed(): void {
    const processed = this.processed;
    this.processed = null;
    this.processing = false;
    if (!processed) return;
    processed.chain.dispose();
    processed.tail.disconnect();
    processed.monitor.disconnect();
    processed.track.stop();
  }
}
