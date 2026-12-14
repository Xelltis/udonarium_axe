import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, output, signal } from '@angular/core';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { type VoiceBinding, VoiceChoiceService } from '@axe/application/voice/voice-choice.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  PLAIN_VOICE,
  presetOf,
  presetVoice,
  VOICE_BANDS,
  VOICE_PRESETS,
  VOICE_SPACES,
  type VoiceBand,
  type VoiceEffect,
  type VoicePreset,
  type VoiceSpace,
} from '@axe/domain/voice/voice-effect';
import { TranslocoModule } from '@jsverse/transloco';

/** The page of the effects shown: the ready-made voices and binding, or adjusting by hand. */
type EffectsPage = 'choose' | 'adjust';

/** A field of a voice adjusted by a slider. */
type SliderField = 'pitch' | 'body' | 'robot' | 'echo' | 'echoDelay';

/**
 * What is done to this reader's voice as it goes out: a ready-made voice or one adjusted by hand,
 * hearing it back, and the voices bound to characters.
 *
 * A voice chosen here changes the one in effect just now (see `VoiceChoiceService`): the voice bound
 * to the character the chat speaks as, where there is one, else the one kept in this browser. Hearing
 * one's own voice stops as the page is left.
 */
@Component({
  selector: 'voice-effects',
  templateUrl: './voice-effects.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
})
export class VoiceEffectsComponent {
  protected readonly call = inject(VoiceCallService);
  private readonly choice = inject(VoiceChoiceService);
  private readonly chatSpeaker = inject(ChatSpeakerService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);

  /** Told as the reader goes back to the call's panel. */
  readonly closed = output<void>();

  protected readonly presets = VOICE_PRESETS;
  protected readonly bands = VOICE_BANDS;
  protected readonly spaces = VOICE_SPACES;
  protected readonly page = signal<EffectsPage>('choose');
  protected readonly voice = this.choice.voice;
  protected readonly preset = computed(() => presetOf(this.voice()));
  protected readonly ownPreset = computed(() => presetOf(this.choice.ownVoice()));
  /** The character whose voice is changed here, or null where the voice kept in this browser is. */
  protected readonly editing = this.choice.boundCharacter;

  /** The characters this reader may speak as, a voice being bound only to one of them. */
  protected readonly characters = computed(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    return this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter((character) => {
        this.objectChange.fieldsVersionOf(character.identifier)();
        return !character.nonTalkFlag && this.chatSpeaker.maySpeakAs(character.identifier);
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  /** The voices bound to the characters this reader may speak as. */
  protected readonly bindings = computed(() => {
    const mine = new Set(this.characters());
    return this.choice.bindings().filter((binding) => mine.has(binding.character));
  });

  /** The character chosen to bind the voice to; the one the chat speaks as, at first. */
  private readonly chosen = signal('');
  protected readonly chosenCharacter = computed(() => {
    const characters = this.characters();
    const wanted = this.chosen() || this.choice.speakingCharacter()?.identifier || '';
    return characters.find((character) => character.identifier === wanted) ?? characters[0] ?? null;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => void this.call.setHearingSelf(false));
  }

  protected choose(preset: VoicePreset): void {
    this.choice.setVoice(presetVoice(preset));
  }

  protected toggleHearing(): void {
    void this.call.setHearingSelf(!this.call.hearingSelf());
  }

  protected chooseCharacter(event: Event): void {
    this.chosen.set((event.target as HTMLSelectElement).value);
  }

  protected bindChosen(): void {
    const character = this.chosenCharacter();
    if (character) this.choice.bind(character, this.voice());
  }

  protected unbind(binding: VoiceBinding): void {
    this.choice.unbind(binding.character);
  }

  protected presetLabelOf(voice: VoiceEffect): string {
    const preset = presetOf(voice);
    return preset ? `voice.effects.preset.${preset}` : 'voice.effects.custom';
  }

  protected chooseOwn(event: Event): void {
    const preset = (event.target as HTMLSelectElement).value;
    if ((VOICE_PRESETS as readonly string[]).includes(preset))
      this.choice.setOwnVoice(presetVoice(preset as VoicePreset));
  }

  protected onSlider(field: SliderField, event: Event): void {
    this.change({ [field]: (event.target as HTMLInputElement).valueAsNumber });
  }

  protected setBand(band: VoiceBand): void {
    this.change({ band });
  }

  protected setSpace(space: VoiceSpace): void {
    this.change({ space });
  }

  protected reset(): void {
    this.choice.setVoice(PLAIN_VOICE);
  }

  /** A value that goes either way, with its sign written also above 0. */
  protected signedLabel(value: number): string {
    return value > 0 ? `+${value}` : `${value}`;
  }

  protected back(): void {
    if (this.page() === 'adjust') this.page.set('choose');
    else this.closed.emit();
  }

  private change(change: Partial<VoiceEffect>): void {
    this.choice.setVoice({ ...this.voice(), ...change });
  }
}
