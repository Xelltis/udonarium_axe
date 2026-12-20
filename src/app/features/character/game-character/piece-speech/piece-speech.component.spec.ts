import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { SpeechBubble } from '@axe/application/chat/speech-bubble.service';
import { RenderLiteService } from '@axe/application/ui/render-lite.service';
import { ThemeService } from '@axe/application/ui/theme.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { PieceSpeechComponent } from '@axe/features/character/game-character/piece-speech/piece-speech.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { BalloonOutlineComponent } from '@axe/ui/balloon/balloon-outline.component';

describe('PieceSpeechComponent', () => {
  let fixture: ComponentFixture<PieceSpeechComponent>;

  const said = (some: Partial<SpeechBubble>): SpeechBubble => ({
    key: 1,
    messageIdentifier: 'line',
    shape: 'normal',
    text: 'やあ',
    stamp: null,
    messBubbleLight: '',
    messBubbleDark: '',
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

  it('fills the balloon with the bubble its line asked for on this reader’s page, and writes on it in black or white', () => {
    const outline = () => fixture.debugElement.query(By.directive(BalloonOutlineComponent)).componentInstance;
    const theme = TestBed.inject(ThemeService);
    theme.theme.set('light');

    says(said({ messBubbleLight: '#ffcc88', messBubbleDark: '#223344' }));
    expect([outline().ground(), bubbleOf()!.style.color]).toEqual(['#ffcc88', '#000000']);

    theme.theme.set('dark');
    fixture.detectChanges();
    expect([outline().ground(), bubbleOf()!.style.color]).toEqual(['#223344', '#ffffff']);

    says(said({ key: 2 }));
    expect([outline().ground(), bubbleOf()!.style.color]).toEqual(['', '']);
    theme.theme.set('auto');
  });
});
