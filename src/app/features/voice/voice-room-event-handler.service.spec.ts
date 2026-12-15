import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { VoiceRoomEventHandlerService } from '@axe/features/voice/voice-room-event-handler.service';

describe('VoiceRoomEventHandlerService', () => {
  const carriesVoice = signal(true);
  const close = vi.fn(() => true);

  beforeEach(() => {
    carriesVoice.set(true);
    close.mockClear();
    TestBed.configureTestingModule({
      providers: [
        { provide: ServerFeaturesService, useValue: { carriesVoice } },
        { provide: RoomPanelService, useValue: { close } },
      ],
    });
  });

  it('closes the voice call’s panel as the room stops carrying the call, and only then', () => {
    TestBed.inject(VoiceRoomEventHandlerService);
    TestBed.tick();
    expect(close).not.toHaveBeenCalled();

    carriesVoice.set(false);
    TestBed.tick();
    expect(close).toHaveBeenCalledExactlyOnceWith('voiceCall');

    carriesVoice.set(true);
    TestBed.tick();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
