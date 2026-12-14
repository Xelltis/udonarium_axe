import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { VoiceChoiceService } from '@axe/application/voice/voice-choice.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PLAIN_VOICE, presetVoice } from '@axe/domain/voice/voice-effect';
import { VoiceEffectsComponent } from '@axe/features/voice/voice-effects/voice-effects.component';
import { installVoiceWords } from '@axe/features/voice/voice-words';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

describe('VoiceEffectsComponent', () => {
  let fixture: ComponentFixture<VoiceEffectsComponent>;
  let call: { hearingSelf: ReturnType<typeof signal<boolean>>; setHearingSelf: ReturnType<typeof vi.fn> };
  let choice: VoiceChoiceService;
  let stopWords: () => void;

  const root = () => fixture.nativeElement as HTMLElement;
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) =>
    root().querySelector<T>(`[data-testid="${id}"]`);

  function character(name: string, voiceEffect = ''): GameCharacter {
    const made = GameCharacter.create(name, 1, '');
    made.voiceEffect = voiceEffect;
    return made;
  }

  async function open(): Promise<void> {
    const hearingSelf = signal(false);
    call = {
      hearingSelf,
      setHearingSelf: vi.fn(async (on: boolean) => hearingSelf.set(on)),
    };
    TestBed.configureTestingModule({
      imports: [VoiceEffectsComponent],
      providers: [...TEST_PROVIDERS, { provide: VoiceCallService, useValue: call }],
    });
    const transloco = TestBed.inject(TranslocoService);
    transloco.setActiveLang('ja');
    stopWords = installVoiceWords(transloco);
    PeerCursor.createMyCursor();
    choice = TestBed.inject(VoiceChoiceService);
    fixture = TestBed.createComponent(VoiceEffectsComponent);
    await fixture.whenStable();
  }

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) await Promise.resolve();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function slide(id: string, value: number): void {
    const input = byTestId<HTMLInputElement>(id)!;
    input.value = `${value}`;
    input.dispatchEvent(new Event('input'));
  }

  afterEach(() => {
    stopWords?.();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    localStorage.removeItem(STORAGE_KEYS.voiceCall);
    vi.restoreAllMocks();
  });

  it('offers the ready-made voices, the one in effect checked, and changes it', async () => {
    await open();
    expect(byTestId('voice-preset-plain')!.getAttribute('aria-checked')).toBe('true');

    byTestId('voice-preset-giant')!.click();
    await settle();

    expect(choice.ownVoice()).toEqual(presetVoice('giant'));
    expect(byTestId('voice-preset-giant')!.getAttribute('aria-checked')).toBe('true');
    expect(byTestId('voice-preset-plain')!.getAttribute('aria-checked')).toBe('false');
  });

  it('says it changes the voice bound to the character the chat speaks as, and changes that one', async () => {
    await open();
    const boss = character('盗賊ギルドの親分', 'giant');
    TestBed.inject(ChatSpeakerService).set(boss.identifier);
    await settle();

    expect(byTestId('voice-effects-editing')!.textContent).toContain('盗賊ギルドの親分に結びつけた声を変えます');
    byTestId('voice-preset-fairy')!.click();
    await settle();

    expect(boss.voiceEffect).toBe('fairy');
    expect(choice.ownVoice()).toEqual(PLAIN_VOICE);
  });

  it('lets the reader hear their own voice, and stops it as the page is left', async () => {
    await open();

    byTestId('voice-hear-self')!.click();
    await settle();
    expect(call.setHearingSelf).toHaveBeenLastCalledWith(true);
    expect(byTestId('voice-hear-self')!.getAttribute('aria-pressed')).toBe('true');
    expect(byTestId('voice-hear-self')!.textContent).toContain('自分の声を聞く（オン）');

    fixture.destroy();
    expect(call.setHearingSelf).toHaveBeenLastCalledWith(false);
  });

  it('binds the voice in effect to the character chosen, lists it, and takes it off', async () => {
    await open();
    character('森の案内人');
    const thief = character('盗賊');
    choice.setOwnVoice(presetVoice('robot'));
    await settle();

    const select = byTestId<HTMLSelectElement>('voice-bind-character')!;
    select.value = thief.identifier;
    select.dispatchEvent(new Event('change'));
    byTestId('voice-bind')!.click();
    await settle();

    expect(thief.voiceEffect).toBe('robot');
    expect(byTestId('voice-bindings')!.textContent).toContain('盗賊');
    expect(byTestId('voice-bindings')!.textContent).toContain('ロボット');

    byTestId(`voice-unbind-${thief.identifier}`)!.click();
    await settle();

    expect(thief.voiceEffect).toBe('');
    expect(byTestId('voice-bindings')!.textContent!.trim()).toBe('');
  });

  it('lists no character the reader may not speak as, nor the voice bound to it', async () => {
    await open();
    const npc = character('隠れた黒幕', 'giant');
    const speaker = TestBed.inject(ChatSpeakerService);
    vi.spyOn(speaker, 'maySpeakAs').mockImplementation((identifier) => identifier !== npc.identifier);
    character('自分のキャラ');
    await settle();

    expect(root().textContent).not.toContain('隠れた黒幕');
  });

  it('changes the voice of the characters with none bound, and of the name, from its own choice', async () => {
    await open();
    const boss = character('親分', 'giant');
    TestBed.inject(ChatSpeakerService).set(boss.identifier);
    await settle();

    const select = byTestId<HTMLSelectElement>('voice-own-voice')!;
    select.value = 'phone';
    select.dispatchEvent(new Event('change'));
    await settle();

    expect(choice.ownVoice()).toEqual(presetVoice('phone'));
    expect(boss.voiceEffect).toBe('giant');
  });

  it('adjusts each part of the voice by hand', async () => {
    await open();
    byTestId('voice-effects-adjust')!.click();
    await settle();

    slide('voice-adjust-pitch', 7);
    slide('voice-adjust-body', 2);
    slide('voice-adjust-robot', 30);
    byTestId('voice-band-radio')!.click();
    byTestId('voice-space-room')!.click();
    slide('voice-adjust-echo', 40);
    await settle();
    slide('voice-adjust-echo-delay', 250);
    await settle();

    expect(choice.ownVoice()).toEqual({
      pitch: 7,
      body: 2,
      robot: 30,
      band: 'radio',
      space: 'room',
      echo: 40,
      echoDelay: 250,
    });
    expect(root().textContent).toContain('+7 半音');
    expect(root().textContent).toContain('0.25秒');
  });

  it('lets the echo’s delay be moved only where there is an echo', async () => {
    await open();
    byTestId('voice-effects-adjust')!.click();
    await settle();

    expect(byTestId<HTMLInputElement>('voice-adjust-echo-delay')!.disabled).toBe(true);
    slide('voice-adjust-echo', 20);
    await settle();
    expect(byTestId<HTMLInputElement>('voice-adjust-echo-delay')!.disabled).toBe(false);
  });

  it('starts the voice over, and goes back to the ready-made voices', async () => {
    await open();
    choice.setOwnVoice(presetVoice('cave'));
    byTestId('voice-effects-adjust')!.click();
    await settle();

    byTestId('voice-adjust-reset')!.click();
    expect(choice.ownVoice()).toEqual(PLAIN_VOICE);

    byTestId('voice-adjust-from-preset')!.click();
    await settle();
    expect(byTestId('voice-adjust')).toBeNull();
    expect(byTestId('voice-preset-plain')).not.toBeNull();
  });

  it('goes back from adjusting to the ready-made voices, and from those to the call’s panel', async () => {
    await open();
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    byTestId('voice-effects-adjust')!.click();
    await settle();

    byTestId('voice-effects-back')!.click();
    await settle();
    expect(byTestId('voice-preset-plain')).not.toBeNull();
    expect(closed).not.toHaveBeenCalled();

    byTestId('voice-effects-back')!.click();
    expect(closed).toHaveBeenCalled();
  });

  it('checks “adjust” for a voice that is none of the ready-made ones', async () => {
    await open();

    choice.setOwnVoice({ ...PLAIN_VOICE, pitch: 2 });
    await settle();

    expect(root().querySelector('[role="radio"][aria-checked="true"]')).toBeNull();
    expect(byTestId('voice-effects-adjust')!.className).toContain('bg-ui-accent-solid');
  });
});
