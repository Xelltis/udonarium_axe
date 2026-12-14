import { readVoiceCallRoom, writeVoiceCallRoom } from '@axe/core/storage/voice-call-room';
import { refuseSessionStorage } from '@axe/testing/refused-storage';

describe('the room whose voice call this tab was in', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the room noted for the tab, and forgets it given none', () => {
    expect(readVoiceCallRoom()).toBe('');

    writeVoiceCallRoom('room-1');
    expect(readVoiceCallRoom()).toBe('room-1');
    expect(localStorage.length).toBe(0);

    writeVoiceCallRoom('');
    expect(readVoiceCallRoom()).toBe('');
  });

  it('keeps nothing, and throws nothing, where the browser refuses its storage', () => {
    refuseSessionStorage();

    expect(() => writeVoiceCallRoom('room-1')).not.toThrow();
    expect(readVoiceCallRoom()).toBe('');
  });
});
