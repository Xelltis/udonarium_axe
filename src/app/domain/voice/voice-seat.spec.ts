import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  isInVoiceCall,
  isVoiceSending,
  mayVoiceSpeak,
  voiceSeatOf,
  voiceSeatOnJoining,
  voiceSeatOnRole,
  voiceSpeakAsOf,
  voiceSpeakAsOnSeat,
} from '@axe/domain/voice/voice-seat';

describe('where a seat stands in the voice call', () => {
  it('reads the four places and takes anything else for out of the call', () => {
    expect(voiceSeatOf('listen')).toBe('listen');
    expect(voiceSeatOf('on')).toBe('on');
    expect(voiceSeatOf('off')).toBe('off');
    expect(voiceSeatOf('')).toBe('');
    expect(voiceSeatOf('speaking')).toBe('');
    expect(voiceSeatOf(undefined)).toBe('');
  });

  it("reads the name to transcribe under, the seat's own unless it asks for its character", () => {
    expect(voiceSpeakAsOf('character')).toBe('character');
    expect(voiceSpeakAsOf('name')).toBe('name');
    expect(voiceSpeakAsOf('')).toBe('name');
    expect(voiceSpeakAsOf(3)).toBe('name');
  });

  it('writes the character spoken as for the transcription only where the seat asks for it and speaks as one', () => {
    expect(voiceSpeakAsOnSeat('character', 'hero')).toBe('hero');
    expect(voiceSpeakAsOnSeat('character', '')).toBe('name');
    expect(voiceSpeakAsOnSeat('name', 'hero')).toBe('name');
  });

  it('counts listening and either microphone as in the call, and only a microphone on as sending', () => {
    expect(isInVoiceCall('')).toBe(false);
    expect(['listen', 'on', 'off'].map((seat) => isInVoiceCall(voiceSeatOf(seat)))).toEqual([true, true, true]);
    expect(['listen', 'on', 'off', ''].map((seat) => isVoiceSending(voiceSeatOf(seat)))).toEqual([
      false,
      true,
      false,
      false,
    ]);
  });

  it('lets the game master and the players speak, and a guest only listen', () => {
    expect(mayVoiceSpeak(PeerRole.GameMaster)).toBe(true);
    expect(mayVoiceSpeak(PeerRole.Player)).toBe(true);
    expect(mayVoiceSpeak(PeerRole.Guest)).toBe(false);
  });

  it('joins with the microphone as asked, and a guest as a listener whatever it asked', () => {
    expect(voiceSeatOnJoining(PeerRole.Player, true)).toBe('on');
    expect(voiceSeatOnJoining(PeerRole.GameMaster, false)).toBe('off');
    expect(voiceSeatOnJoining(PeerRole.Guest, true)).toBe('listen');
  });

  it('stops a seat made a guest speaking, and lets a guest made a player start with the microphone off', () => {
    expect(voiceSeatOnRole('on', PeerRole.Guest)).toBe('listen');
    expect(voiceSeatOnRole('off', PeerRole.Guest)).toBe('listen');
    expect(voiceSeatOnRole('listen', PeerRole.Player)).toBe('off');
    expect(voiceSeatOnRole('listen', PeerRole.GameMaster)).toBe('off');
  });

  it('leaves a seat out of the call out, and one whose role changes nothing as it was', () => {
    expect(voiceSeatOnRole('', PeerRole.Player)).toBe('');
    expect(voiceSeatOnRole('', PeerRole.Guest)).toBe('');
    expect(voiceSeatOnRole('on', PeerRole.GameMaster)).toBe('on');
    expect(voiceSeatOnRole('off', PeerRole.Player)).toBe('off');
    expect(voiceSeatOnRole('listen', PeerRole.Guest)).toBe('listen');
  });
});
