import { Logger } from '@axe/core/logging/logger';
import type { SpeechAnswer } from '@axe/core/network/connection';
import {
  readVoiceRefusal,
  SPEECH_ENDED_AT,
  SPEECH_REFUSALS_FOR_THE_SEAT,
  SPEECH_REFUSALS_UNTIL_ON,
} from '@axe/core/network/server/server-protocol';

const HTTP_UNAUTHORIZED = 401;

/** The room's route for the speech it transcribes, as a seat in it reaches it. */
export interface SpeechRoute {
  /** The route itself: `<room server>/v1/rooms/<roomKey>/voice/speech`. */
  readonly url: string;
  /** What every request to the voice routes carries, the seat's key to them swapped in as each fresh one comes. */
  readonly headers: Headers;
  /** Asks for a fresh key, for one turned down, resolving with whether one came. */
  renewKey(): Promise<boolean>;
}

/**
 * Sends a clip of speech, a WAV file, to the room's transcription, the speech having ended at
 * `endedAt` by the room server's clock. A key turned down is renewed and the clip sent once again; a
 * refusal says whether to send the next clip, to hold clips back until transcription is on, or to send
 * none for the seat as it stands; anything else loses the clip alone.
 */
export async function sendSpeech(
  route: SpeechRoute,
  clip: Blob,
  endedAt: number,
  fetchImpl: typeof fetch = fetch
): Promise<SpeechAnswer> {
  const url = `${route.url}?${SPEECH_ENDED_AT}=${Math.round(endedAt)}`;
  let renewed = false;
  for (;;) {
    const headers = new Headers(route.headers);
    headers.set('Content-Type', 'audio/wav');
    let response: Response;
    try {
      response = await fetchImpl(url, { method: 'POST', headers, body: clip });
    } catch {
      return 'dropped';
    }
    if (response.ok) return 'heard';
    if (response.status === HTTP_UNAUTHORIZED && !renewed) {
      renewed = true;
      if (await route.renewKey().catch(() => false)) continue;
      return 'dropped';
    }
    return speechAnswerOf(readVoiceRefusal(await response.json().catch(() => null)));
  }
}

/** What to do after a refusal of a clip, by its code. */
export function speechAnswerOf(code: string | null): SpeechAnswer {
  if ((SPEECH_REFUSALS_FOR_THE_SEAT as readonly (string | null)[]).includes(code)) return 'refused';
  if ((SPEECH_REFUSALS_UNTIL_ON as readonly (string | null)[]).includes(code)) return 'paused';
  if (code === 'invalid-audio') Logger.warn('[ServerSpeech] the room server could not read a clip of speech');
  return 'dropped';
}
