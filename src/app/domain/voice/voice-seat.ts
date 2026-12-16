import { PeerRole } from '@axe/domain/peer/peer-role';

/**
 * Where a seat stands in the voice call: out of it, listening only, or in it with its microphone on
 * or off. The seat writes its own, and the others read it to know whose voice to take in.
 */
export type VoiceSeat = '' | 'listen' | 'on' | 'off';

/** Under which name the transcription writes a seat's lines: its own, or the character it speaks as. */
export type VoiceSpeakAs = 'name' | 'character';

/** The value as a place in the call, reading anything unknown as out of it. */
export function voiceSeatOf(value: unknown): VoiceSeat {
  return value === 'listen' || value === 'on' || value === 'off' ? value : '';
}

/** The value as the name the transcription writes under, reading anything unknown as the seat's own. */
export function voiceSpeakAsOf(value: unknown): VoiceSpeakAs {
  return value === 'character' ? 'character' : 'name';
}

/**
 * What a seat in the call writes for the room server's transcription to name its lines by: the
 * character it speaks as where it chose to be named by its character and speaks as one, else `name`.
 */
export function voiceSpeakAsOnSeat(speakAs: VoiceSpeakAs, character: string): string {
  return speakAs === 'character' && character ? character : 'name';
}

/** Whether a seat is in the call, listening or with its microphone. */
export function isInVoiceCall(seat: VoiceSeat): boolean {
  return seat !== '';
}

/** Whether a seat sends its voice to the others just now. */
export function isVoiceSending(seat: VoiceSeat): boolean {
  return seat === 'on';
}

/** Whether a role may speak in the call: the game master and the players may, and a guest only listens. */
export function mayVoiceSpeak(role: PeerRole): boolean {
  return role !== PeerRole.Guest;
}

/** Where a seat stands on joining the call, with its microphone on as asked where its role lets it speak. */
export function voiceSeatOnJoining(role: PeerRole, microphoneOn: boolean): VoiceSeat {
  if (!mayVoiceSpeak(role)) return 'listen';
  return microphoneOn ? 'on' : 'off';
}

/**
 * Where a seat in the call stands once its role has changed: a seat made a guest stops speaking and
 * listens, and a guest let speak starts with its microphone off, to turn on when it chooses. A seat
 * out of the call stays out, and one whose role changes nothing stays as it was.
 */
export function voiceSeatOnRole(seat: VoiceSeat, role: PeerRole): VoiceSeat {
  if (!isInVoiceCall(seat)) return '';
  if (!mayVoiceSpeak(role)) return 'listen';
  return seat === 'listen' ? 'off' : seat;
}
