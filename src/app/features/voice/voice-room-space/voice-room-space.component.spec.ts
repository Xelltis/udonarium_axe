import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { VoiceRoomSpaceComponent } from '@axe/features/voice/voice-room-space/voice-room-space.component';
import { installVoiceWords } from '@axe/features/voice/voice-words';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

describe('VoiceRoomSpaceComponent', () => {
  let fixture: ComponentFixture<VoiceRoomSpaceComponent>;
  let stopWords: () => void;

  const root = () => fixture.nativeElement as HTMLElement;
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) =>
    root().querySelector<T>(`[data-testid="${id}"]`);
  const chosen = () =>
    [...root().querySelectorAll('[role="radio"][aria-checked="true"]')].map((chip) => chip.textContent?.trim());

  async function open(role: PeerRole = PeerRole.GameMaster): Promise<void> {
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = role;
    fixture = TestBed.createComponent(VoiceRoomSpaceComponent);
    await fixture.whenStable();
  }

  async function settle(): Promise<void> {
    for (let i = 0; i < 5; i++) await Promise.resolve();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const transloco = TestBed.inject(TranslocoService);
    transloco.setActiveLang('ja');
    stopWords = installVoiceWords(transloco);
  });

  afterEach(() => {
    stopWords();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('is drawn for the game master alone', async () => {
    await open(PeerRole.Player);
    expect(byTestId('voice-room-space')).toBeNull();
    fixture.destroy();

    await open(PeerRole.GameMaster);
    expect(byTestId('voice-room-space')).not.toBeNull();
  });

  it('offers every space, the one the room rings in chosen', async () => {
    Config.instance.voiceRoomSpace = 'cave';
    await open();
    await settle();

    const names = [...root().querySelectorAll('[role="radio"]')].map((chip) => chip.textContent?.trim());
    expect(names).toEqual(['なし', '部屋', '広間', '洞窟', '聖堂', '山びこ']);
    expect(chosen()).toEqual(['洞窟']);
    expect(byTestId('voice-room-space')!.textContent).toContain('聞く人の端末で、通話の全員の声に響きがかかります。');
  });

  it('rings the room in the space pressed, and in none again', async () => {
    await open();
    expect(chosen()).toEqual(['なし']);

    byTestId('voice-room-space-chapel')!.click();
    await settle();
    expect(Config.instance.voiceRoomSpace).toBe('chapel');
    expect(chosen()).toEqual(['聖堂']);

    byTestId('voice-room-space-none')!.click();
    await settle();
    expect(Config.instance.voiceRoomSpace).toBe('none');
  });
});
