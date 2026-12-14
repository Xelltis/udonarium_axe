import { computed, inject, Injectable } from '@angular/core';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VoiceSettingsService } from '@axe/application/voice/voice-settings.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { readBoundVoice, sameVoice, type VoiceEffect, writeBoundVoice } from '@axe/domain/voice/voice-effect';

/** A character with a voice bound to it, and that voice. */
export interface VoiceBinding {
  readonly character: GameCharacter;
  readonly voice: VoiceEffect;
}

/**
 * Which voice this reader goes out with in the call, and where it is kept.
 *
 * A voice can be bound to a character, kept on the character in the room's save, and anyone speaking
 * as that character in the chat goes out with it. Speaking as anyone else, or as themselves, a reader
 * goes out with the voice kept in this browser. A voice chosen or adjusted changes the one in effect
 * just now: the character's where it has one bound, else this browser's.
 */
@Injectable({ providedIn: 'root' })
export class VoiceChoiceService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly chatSpeaker = inject(ChatSpeakerService);
  private readonly settingsService = inject(VoiceSettingsService);

  /** The character the chat speaks as, where it is one this reader may still speak as. */
  readonly speakingCharacter = computed(() => {
    const identifier = this.chatSpeaker.identifier();
    this.objectChange.fieldsVersionOf(identifier)();
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    return this.chatSpeaker.current();
  });

  /** The voice bound to the character the chat speaks as, or null where it has none. */
  private readonly boundVoice = computed<VoiceEffect | null>(() => {
    const character = this.speakingCharacter();
    if (!character) return null;
    this.objectChange.fieldsVersionOf(character.identifier)();
    return readBoundVoice(character.voiceEffect);
  });

  /** The character whose bound voice is in effect, or null where this browser's is. */
  readonly boundCharacter = computed(() => (this.boundVoice() ? this.speakingCharacter() : null));

  /** The voice this reader goes out with just now. */
  readonly voice = computed<VoiceEffect>(() => this.boundVoice() ?? this.settingsService.settings().voice, {
    equal: sameVoice,
  });

  /** The voice kept in this browser, for whoever has no voice of their own bound. */
  readonly ownVoice = computed(() => this.settingsService.settings().voice);

  /** The characters with a voice bound to them, in the order the room keeps them. */
  readonly bindings = computed<VoiceBinding[]>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const bindings: VoiceBinding[] = [];
    for (const character of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
      this.objectChange.fieldsVersionOf(character.identifier)();
      const voice = readBoundVoice(character.voiceEffect);
      if (voice) bindings.push({ character, voice });
    }
    return bindings;
  });

  /** Changes the voice in effect just now: the bound character's, else the one kept in this browser. */
  setVoice(voice: VoiceEffect): void {
    const character = this.boundCharacter();
    if (character) this.bind(character, voice);
    else this.setOwnVoice(voice);
  }

  /** Changes the voice kept in this browser. */
  setOwnVoice(voice: VoiceEffect): void {
    this.settingsService.update((settings) => ({ ...settings, voice }));
  }

  /** Binds a voice to a character this reader may speak as, in place of any bound before. */
  bind(character: GameCharacter, voice: VoiceEffect): void {
    if (!this.chatSpeaker.maySpeakAs(character.identifier)) return;
    const written = writeBoundVoice(voice);
    if (character.voiceEffect !== written) character.voiceEffect = written;
  }

  /** Takes the voice bound to a character off it, so whoever speaks as it keeps their own. */
  unbind(character: GameCharacter): void {
    if (!this.chatSpeaker.maySpeakAs(character.identifier)) return;
    if (character.voiceEffect !== '') character.voiceEffect = '';
  }
}
