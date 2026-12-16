import { PLAIN_CHAIN, sameChain, type VoiceChainPlan } from '@axe/core/voice/voice-chain-plan';
import { loadVoiceChain, type VoiceChain, type VoiceChainMaker } from '@axe/core/voice/voice-outlet';

/** How long the voices take to pass from going straight out to going through the space, in seconds. */
const STRAIGHT_GLIDE_S = 0.05;

/**
 * The space every voice this reader hears rings in on its way to the speakers: the others' voices
 * and this reader's own heard back, all fed to `input`.
 *
 * The voices go straight out until a space is asked for. The chain of effects is then loaded and
 * built, and the voices pass over to it as it sounds; once built it carries them from then on, a
 * space taken away letting them through it as they come.
 */
export class VoiceRoomStage {
  /** Where every voice heard comes in. */
  readonly input: GainNode;
  private readonly straight: GainNode;
  private chain: VoiceChain | null = null;
  private building: Promise<VoiceChain | null> | null = null;
  private plan: VoiceChainPlan = PLAIN_CHAIN;
  private turn = 0;
  private disposed = false;

  constructor(
    private readonly context: AudioContext,
    private readonly loadChain: () => Promise<VoiceChainMaker> = loadVoiceChain
  ) {
    this.input = context.createGain();
    this.straight = context.createGain();
    this.input.connect(this.straight);
    this.straight.connect(context.destination);
  }

  /** Has every voice ring as the plan says, in place of how it rang; the last plan asked for stands. */
  async apply(plan: VoiceChainPlan): Promise<void> {
    const turn = ++this.turn;
    this.plan = plan;
    if (!this.chain && sameChain(plan, PLAIN_CHAIN)) return;
    const chain = await this.ensureChain();
    if (!chain || this.disposed || turn !== this.turn) return;
    await chain.apply(this.plan);
    if (this.disposed || turn !== this.turn) return;
    this.straight.gain.setTargetAtTime(0, this.context.currentTime, STRAIGHT_GLIDE_S);
  }

  /** Lets every node go; nothing is heard through the stage after. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.chain?.dispose();
    this.chain = null;
    this.input.disconnect();
    this.straight.disconnect();
  }

  private ensureChain(): Promise<VoiceChain | null> {
    if (this.chain) return Promise.resolve(this.chain);
    this.building ??= this.loadChain().then(
      (makeChain) => {
        this.building = null;
        if (this.disposed) return null;
        this.chain = makeChain(this.context, this.input, this.context.destination);
        return this.chain;
      },
      () => {
        this.building = null;
        return null;
      }
    );
    return this.building;
  }
}
