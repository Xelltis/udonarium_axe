import { PLAIN_CHAIN, type VoiceChainPlan, type VoiceChainReverb } from '@axe/core/voice/voice-chain-plan';
import { SPACE_REVERBS } from '@axe/domain/voice/voice-effect';

/**
 * The space the whole call rings in, as the game master chooses it for the room: every voice heard
 * in the call rings in it on each listener's own screen, a reader's own voice heard back too.
 */
export const VOICE_ROOM_SPACES = ['none', 'room', 'hall', 'cave', 'chapel', 'echo'] as const;

export type VoiceRoomSpace = (typeof VOICE_ROOM_SPACES)[number];

/** How a chapel rings: long, and heard well over the voice as it came. */
const CHAPEL_REVERB: VoiceChainReverb = { seconds: 4.5, wet: 0.36 };

/** The value as a space of the room, reading anything unknown as none. */
export function voiceRoomSpaceOf(value: unknown): VoiceRoomSpace {
  return (VOICE_ROOM_SPACES as readonly unknown[]).includes(value) ? (value as VoiceRoomSpace) : 'none';
}

/**
 * What the chain of effects does to every voice heard in a space of the room: ringing as the space
 * does, or, out of doors, coming back from far off a few times, softer each time.
 */
export function voiceRoomChainOf(space: VoiceRoomSpace): VoiceChainPlan {
  switch (space) {
    case 'none':
      return PLAIN_CHAIN;
    case 'chapel':
      return { ...PLAIN_CHAIN, reverb: CHAPEL_REVERB };
    case 'echo':
      return { ...PLAIN_CHAIN, echo: { delay: 0.45, feedback: 0.35, wet: 0.45 } };
    default:
      return { ...PLAIN_CHAIN, reverb: SPACE_REVERBS[space] };
  }
}

/** How far down an echo has died once it is no longer heard: 60 dB, as a reverb's length is told. */
const ECHO_GONE = 0.001;

/** How long a space goes on ringing after a voice in it ends, in seconds; 0 for none. */
export function voiceRoomTailOf(space: VoiceRoomSpace): number {
  const plan = voiceRoomChainOf(space);
  const reverb = plan.reverb?.seconds ?? 0;
  const echo = plan.echo ? plan.echo.delay * Math.ceil(Math.log(ECHO_GONE) / Math.log(plan.echo.feedback)) : 0;
  return Math.max(reverb, echo);
}
