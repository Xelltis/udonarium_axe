import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { VoiceSettingsService } from '@axe/application/voice/voice-settings.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { VoicePushKeyEventHandlerService } from '@axe/features/voice/voice-push-key-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('VoicePushKeyEventHandlerService', () => {
  let call: { phase: ReturnType<typeof signal<'out' | 'joining' | 'in'>>; setPushing: ReturnType<typeof vi.fn> };

  function press(
    type: 'keydown' | 'keyup',
    code: string,
    init: KeyboardEventInit = {},
    target: EventTarget = document.body
  ) {
    const event = new KeyboardEvent(type, { code, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  }

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.voiceCall);
    call = { phase: signal<'out' | 'joining' | 'in'>('in'), setPushing: vi.fn() };
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: VoiceCallService, useValue: call }],
    });
    TestBed.inject(VoiceSettingsService).update((settings) => ({ ...settings, talkMode: 'push' }));
    TestBed.inject(VoicePushKeyEventHandlerService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    localStorage.removeItem(STORAGE_KEYS.voiceCall);
    document.body.replaceChildren();
  });

  it('sends the voice out while the key is held, once however long it repeats, and stops as it is let go', () => {
    const down = press('keydown', 'KeyV');
    press('keydown', 'KeyV', { repeat: true });
    expect(call.setPushing.mock.calls).toEqual([[true]]);
    expect(down.defaultPrevented).toBe(true);

    press('keyup', 'KeyV');
    expect(call.setPushing.mock.calls).toEqual([[true], [false]]);
  });

  it('answers the key chosen in the settings, and no other', () => {
    TestBed.inject(VoiceSettingsService).update((settings) => ({ ...settings, pushKey: 'KeyB' }));

    press('keydown', 'KeyV');
    expect(call.setPushing).not.toHaveBeenCalled();
    press('keydown', 'KeyB');
    expect(call.setPushing).toHaveBeenLastCalledWith(true);
  });

  it('stops when the key that started it is let go, though the key was changed meanwhile', () => {
    press('keydown', 'KeyV');
    TestBed.inject(VoiceSettingsService).update((settings) => ({ ...settings, pushKey: 'KeyB' }));

    press('keyup', 'KeyV');

    expect(call.setPushing).toHaveBeenLastCalledWith(false);
  });

  it('leaves the key alone while the voice is sent by how loud it is, and out of the call', () => {
    TestBed.inject(VoiceSettingsService).update((settings) => ({ ...settings, talkMode: 'detect' }));
    expect(press('keydown', 'KeyV').defaultPrevented).toBe(false);

    TestBed.inject(VoiceSettingsService).update((settings) => ({ ...settings, talkMode: 'push' }));
    call.phase.set('out');
    expect(press('keydown', 'KeyV').defaultPrevented).toBe(false);

    expect(call.setPushing).not.toHaveBeenCalled();
  });

  it('lets a field typed in keep the key as a letter, and a slider pressed with it not', () => {
    const field = document.body.appendChild(document.createElement('input'));
    expect(press('keydown', 'KeyV', {}, field).defaultPrevented).toBe(false);
    expect(call.setPushing).not.toHaveBeenCalled();

    const slider = document.body.appendChild(document.createElement('input'));
    slider.type = 'range';
    press('keydown', 'KeyV', {}, slider);
    expect(call.setPushing).toHaveBeenLastCalledWith(true);
  });

  it('lets a part of the screen that answered the key first keep it, as the white board editor does', () => {
    const editor = document.body.appendChild(document.createElement('div'));
    editor.addEventListener('keydown', (event) => event.preventDefault());

    press('keydown', 'KeyV', {}, editor);

    expect(call.setPushing).not.toHaveBeenCalled();
  });

  it('leaves a shortcut held with Ctrl, Alt or Meta alone', () => {
    press('keydown', 'KeyV', { ctrlKey: true });
    press('keydown', 'KeyV', { altKey: true });
    press('keydown', 'KeyV', { metaKey: true });

    expect(call.setPushing).not.toHaveBeenCalled();
  });

  it('stops as the window loses the focus, whose let go of the key it would not hear', () => {
    press('keydown', 'KeyV');

    window.dispatchEvent(new Event('blur'));

    expect(call.setPushing).toHaveBeenLastCalledWith(false);
  });

  it('stops as the page is hidden', () => {
    press('keydown', 'KeyV');
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

    document.dispatchEvent(new Event('visibilitychange'));

    expect(call.setPushing).toHaveBeenLastCalledWith(false);
  });

  it('stops hearing the keys once the page is let go', () => {
    TestBed.resetTestingModule();

    press('keydown', 'KeyV');

    expect(call.setPushing).not.toHaveBeenCalled();
  });
});
