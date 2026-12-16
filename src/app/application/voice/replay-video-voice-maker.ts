import type { ReplayVideoVoices } from '@axe/application/replay/replay-video-voices';
import type { ReplayVoicePiece } from '@axe/core/voice/replay-voice-store';
import { PLAIN_CHAIN, sameChain } from '@axe/core/voice/voice-chain-plan';
import { loadVoiceChain, type VoiceChainMaker } from '@axe/core/voice/voice-outlet';
import { REPLAY_QUIET_CAP_MS } from '@axe/domain/replay/video/replay-video-timeline';
import { planReplayVoices, replayVoiceCuesOf } from '@axe/domain/voice/replay-voice-plan';
import { voiceRoomChainOf, voiceRoomSpaceOf, voiceRoomTailOf } from '@axe/domain/voice/voice-room-space';

/** How loud the call's voices are in a replay video's mix, against its music and sound effects. */
export const REPLAY_VIDEO_VOICE_GAIN = 1;

/**
 * The voices of the pieces given, ready to go into a replay video of their recording: laid out on
 * the day's time with every pause in which no one speaks held to the longest quiet stretch the
 * video keeps, read from `read`, and rung in the space each piece's call rang in, whose chain of
 * effects is loaded only when a voice rings in one.
 */
export function makeReplayVideoVoices(
  recordingId: number,
  pieces: readonly ReplayVoicePiece[],
  read: (pieceId: number) => Promise<Blob | null>,
  loadChain: () => Promise<VoiceChainMaker> = loadVoiceChain
): ReplayVideoVoices {
  const sorted = [...pieces].sort((a, b) => a.startedAt - b.startedAt || a.id - b.id);
  const longest = Math.max(0, ...sorted.map((piece) => piece.endedAt - piece.startedAt));
  const between = (fromAt: number, toAt: number): readonly ReplayVoicePiece[] => {
    const first = firstStartingFrom(sorted, fromAt - longest);
    const last = firstStartingFrom(sorted, toAt);
    return sorted.slice(first, last);
  };
  return {
    recordingId,
    heardMsOf: (fromAt, toAt) => planReplayVoices(between(fromAt, toAt), fromAt, toAt, REPLAY_QUIET_CAP_MS).lengthMs,
    cuesOf: (spans) => replayVoiceCuesOf(spans, between, REPLAY_QUIET_CAP_MS, REPLAY_VIDEO_VOICE_GAIN),
    mixing: {
      read: async (pieceId) => {
        const blob = await read(pieceId);
        return blob ? await blob.arrayBuffer() : null;
      },
      tailOf: (space) => voiceRoomTailOf(voiceRoomSpaceOf(space)),
      spaceOf: async (context, space, output) => {
        const plan = voiceRoomChainOf(voiceRoomSpaceOf(space));
        if (sameChain(plan, PLAIN_CHAIN)) return output;
        const makeChain = await loadChain();
        const input = context.createGain();
        await makeChain(context as AudioContext, input, output).apply(plan);
        return input;
      },
    },
  };
}

/** The index of the first piece, of those sorted by when they began, to begin at or after `t`. */
function firstStartingFrom(sorted: readonly ReplayVoicePiece[], t: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle].startedAt < t) low = middle + 1;
    else high = middle;
  }
  return low;
}
