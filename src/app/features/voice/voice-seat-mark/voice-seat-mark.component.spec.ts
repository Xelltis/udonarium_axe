import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { VoiceSeatMarkComponent } from '@axe/features/voice/voice-seat-mark/voice-seat-mark.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('VoiceSeatMarkComponent', () => {
  let fixture: ComponentFixture<VoiceSeatMarkComponent>;
  let speaking: ReturnType<typeof signal<ReadonlySet<string>>>;

  function seat(peerId: string, voice: string): PeerCursor {
    const cursor = new PeerCursor();
    cursor.peerId = peerId;
    cursor.name = peerId;
    cursor.voice = voice;
    cursor.initialize();
    return cursor;
  }

  async function mark(peerId: string, ordered = false): Promise<HTMLElement | null> {
    fixture = TestBed.createComponent(VoiceSeatMarkComponent);
    fixture.componentRef.setInput('peerId', peerId);
    fixture.componentRef.setInput('ordered', ordered);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector('[data-testid="voice-seat-mark"]');
  }

  beforeEach(() => {
    speaking = signal<ReadonlySet<string>>(new Set());
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: VoiceCallService, useValue: { speaking } }],
    });
    PeerCursor.createMyCursor();
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('draws nothing beside a seat out of the call', async () => {
    seat('neko', '');

    expect(await mark('neko')).toBeNull();
  });

  it('shows where a seat stands in the call: its microphone on or off, or listening only', async () => {
    seat('neko', 'on');
    seat('kitsune', 'off');
    seat('mikan', 'listen');

    expect((await mark('neko'))!.textContent!.trim()).toBe('mic');
    expect((await mark('kitsune'))!.textContent!.trim()).toBe('mic_off');
    expect((await mark('mikan'))!.textContent!.trim()).toBe('hearing');
  });

  it('lights while the seat is heard speaking', async () => {
    seat('neko', 'on');
    const drawn = await mark('neko');
    expect(drawn!.hasAttribute('data-speaking')).toBe(false);

    speaking.set(new Set(['neko']));
    await fixture.whenStable();

    expect(drawn!.hasAttribute('data-speaking')).toBe(true);
  });

  it('stands beside the name in a row that sets the order of what it holds', async () => {
    seat('neko', 'on');

    await mark('neko', true);

    expect((fixture.nativeElement as HTMLElement).classList).toContain('order-3');
  });
});
