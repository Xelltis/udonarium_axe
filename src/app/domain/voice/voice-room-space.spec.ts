import { PLAIN_CHAIN } from '@axe/core/voice/voice-chain-plan';
import { SPACE_REVERBS } from '@axe/domain/voice/voice-effect';
import {
  VOICE_ROOM_SPACES,
  voiceRoomChainOf,
  voiceRoomSpaceOf,
  voiceRoomTailOf,
} from '@axe/domain/voice/voice-room-space';

describe('voice-room-space', () => {
  it('reads each space of the room as itself and anything else as none', () => {
    for (const space of VOICE_ROOM_SPACES) expect(voiceRoomSpaceOf(space)).toBe(space);
    expect(voiceRoomSpaceOf('')).toBe('none');
    expect(voiceRoomSpaceOf('stadium')).toBe('none');
    expect(voiceRoomSpaceOf(undefined)).toBe('none');
  });

  it('lets the voices through as they come in no space at all', () => {
    expect(voiceRoomChainOf('none')).toEqual(PLAIN_CHAIN);
  });

  it('rings the room, the hall and the cave as a voice of its own rings in them', () => {
    expect(voiceRoomChainOf('room').reverb).toEqual(SPACE_REVERBS.room);
    expect(voiceRoomChainOf('hall').reverb).toEqual(SPACE_REVERBS.hall);
    expect(voiceRoomChainOf('cave').reverb).toEqual(SPACE_REVERBS.cave);
  });

  it('rings a chapel longer than a cave, and brings the voices back from far off out of doors', () => {
    const chapel = voiceRoomChainOf('chapel');
    expect(chapel.reverb!.seconds).toBeGreaterThan(SPACE_REVERBS.cave.seconds);
    expect(chapel.echo).toBeNull();
    const echo = voiceRoomChainOf('echo');
    expect(echo.reverb).toBeNull();
    expect(echo.echo!.delay).toBeGreaterThan(0.3);
    expect(echo.echo!.feedback).toBeLessThan(1);
  });

  it('changes nothing but how the voices ring', () => {
    for (const space of VOICE_ROOM_SPACES) {
      const plan = voiceRoomChainOf(space);
      expect([plan.pitch, plan.body, plan.ring, plan.band]).toEqual([0, 0, 0, 'none']);
    }
  });

  it('says how long each space rings on after a voice ends: as long as its reverb, or until its echoes die away', () => {
    expect(voiceRoomTailOf('none')).toBe(0);
    expect(voiceRoomTailOf('chapel')).toBe(voiceRoomChainOf('chapel').reverb!.seconds);
    for (const space of ['room', 'hall', 'cave'] as const) {
      expect(voiceRoomTailOf(space)).toBe(SPACE_REVERBS[space].seconds);
    }
    const echo = voiceRoomChainOf('echo').echo!;
    const tail = voiceRoomTailOf('echo');
    expect(echo.feedback ** (tail / echo.delay)).toBeLessThanOrEqual(0.001);
    expect(echo.feedback ** (tail / echo.delay - 1)).toBeGreaterThan(0.001);
  });
});
