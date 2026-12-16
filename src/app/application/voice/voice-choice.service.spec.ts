import { TestBed } from '@angular/core/testing';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { VoiceChoiceService } from '@axe/application/voice/voice-choice.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PLAIN_VOICE, presetVoice } from '@axe/domain/voice/voice-effect';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** Lets the notices of the fields written go out, as they do together on the next microtask. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) await Promise.resolve();
}

describe('VoiceChoiceService', () => {
  let choice: VoiceChoiceService;
  let speaker: ChatSpeakerService;

  function character(identifier: string, voiceEffect = ''): GameCharacter {
    const made = new GameCharacter(identifier);
    made.initialize();
    made.voiceEffect = voiceEffect;
    return made;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    choice = TestBed.inject(VoiceChoiceService);
    speaker = TestBed.inject(ChatSpeakerService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    localStorage.removeItem(STORAGE_KEYS.voiceCall);
  });

  it('goes out with the voice kept in this browser, speaking as oneself', () => {
    choice.setVoice(presetVoice('robot'));

    expect(choice.voice()).toEqual(presetVoice('robot'));
    expect(choice.ownVoice()).toEqual(presetVoice('robot'));
    expect(choice.boundCharacter()).toBeNull();
  });

  it('goes out with this browser’s voice as a character with none bound, and changes that one', () => {
    const thief = character('voice-thief');
    speaker.set(thief.identifier);

    choice.setVoice(presetVoice('low'));

    expect(choice.voice()).toEqual(presetVoice('low'));
    expect(thief.voiceEffect).toBe('');
  });

  it('goes out with the voice bound to the character the chat speaks as, and changes the character’s', async () => {
    const boss = character('voice-boss', 'giant');
    choice.setOwnVoice(presetVoice('robot'));
    speaker.set(boss.identifier);

    expect(choice.voice()).toEqual(presetVoice('giant'));
    expect(choice.boundCharacter()).toBe(boss);

    choice.setVoice(presetVoice('fairy'));
    await settle();

    expect(boss.voiceEffect).toBe('fairy');
    expect(choice.voice()).toEqual(presetVoice('fairy'));
    expect(choice.ownVoice()).toEqual(presetVoice('robot'));
  });

  it('keeps the voice as it is bound to a character, whatever this browser’s is', async () => {
    const guide = character('voice-guide');
    choice.setOwnVoice(presetVoice('robot'));
    speaker.set(guide.identifier);

    choice.bind(guide, PLAIN_VOICE);
    await settle();

    expect(guide.voiceEffect).toBe('plain');
    expect(choice.voice()).toEqual(PLAIN_VOICE);
  });

  it('follows a voice bound or taken off by another seat as it comes', async () => {
    const boss = character('voice-boss-2');
    speaker.set(boss.identifier);
    expect(choice.voice()).toEqual(PLAIN_VOICE);

    boss.voiceEffect = 'cave';
    await settle();
    expect(choice.voice()).toEqual(presetVoice('cave'));

    boss.voiceEffect = '';
    await settle();
    expect(choice.voice()).toEqual(PLAIN_VOICE);
  });

  it('goes back to this browser’s voice as the voice is taken off the character', async () => {
    const boss = character('voice-boss-3', 'giant');
    choice.setOwnVoice(presetVoice('echo'));
    speaker.set(boss.identifier);
    expect(choice.voice()).toEqual(presetVoice('giant'));

    choice.unbind(boss);
    await settle();

    expect(boss.voiceEffect).toBe('');
    expect(choice.voice()).toEqual(presetVoice('echo'));
  });

  it('lists the characters with a voice bound to them', () => {
    const boss = character('voice-boss-4', 'giant');
    character('voice-nobody');
    const guide = character('voice-guide-2', 'fairy');

    expect(choice.bindings().map((binding) => [binding.character, binding.voice])).toEqual([
      [boss, presetVoice('giant')],
      [guide, presetVoice('fairy')],
    ]);
  });

  it('lists a voice bound after the list was read', async () => {
    const boss = character('voice-boss-6');
    expect(choice.bindings()).toEqual([]);

    boss.voiceEffect = 'robot';
    await settle();

    expect(choice.bindings().map((binding) => binding.character)).toEqual([boss]);
  });

  it('binds no voice to a character the reader may not speak as, nor takes one off', () => {
    const boss = character('voice-boss-5', 'giant');
    vi.spyOn(speaker, 'maySpeakAs').mockReturnValue(false);

    choice.bind(boss, presetVoice('robot'));
    choice.unbind(boss);

    expect(boss.voiceEffect).toBe('giant');
  });
});
