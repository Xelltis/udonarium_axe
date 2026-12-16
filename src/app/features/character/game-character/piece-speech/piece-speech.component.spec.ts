import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { SpeechBubble } from '@axe/application/chat/speech-bubble.service';
import { RenderLiteService } from '@axe/application/ui/render-lite.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { PieceSpeechComponent } from '@axe/features/character/game-character/piece-speech/piece-speech.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PieceSpeechComponent', () => {
  let fixture: ComponentFixture<PieceSpeechComponent>;

  const said = (some: Partial<SpeechBubble>): SpeechBubble => ({
    key: 1,
    messageIdentifier: 'line',
    shape: 'normal',
    text: 'やあ',
    stamp: null,
    ...some,
  });

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [PieceSpeechComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(PieceSpeechComponent);
  });

  afterEach(() => localStorage.removeItem(STORAGE_KEYS.renderLite));

  const bubbleOf = () => fixture.nativeElement.querySelector('[data-testid="speech-bubble"]') as HTMLElement | null;

  function says(bubble: SpeechBubble | null): void {
    fixture.componentRef.setInput('bubble', bubble);
    fixture.detectChanges();
  }

  it('draws nothing for a piece that says nothing', () => {
    says(said({}));
    expect(bubbleOf()?.textContent?.trim()).toBe('やあ');

    says(null);
    expect(bubbleOf()).toBeNull();
  });

  it('comes up the way its words are said, and pops up plainly where they are said plainly', () => {
    says(said({ shape: 'shout', text: 'かかってこい！' }));
    expect(bubbleOf()?.className).toContain('vn-enter-shout');
    expect(fixture.nativeElement.querySelector('[data-balloon-shape="shout"]')).not.toBeNull();

    says(said({ key: 2 }));
    expect(bubbleOf()?.className).toContain('animate-speech-pop');
  });

  it('pops up whatever its shape where the table is drawn the lighter way', () => {
    TestBed.inject(RenderLiteService).set('on');
    says(said({ shape: 'shout', text: 'かかってこい！' }));

    expect(bubbleOf()?.className).toContain('animate-speech-pop');
    expect(bubbleOf()?.className).not.toContain('vn-enter-shout');
  });
});
