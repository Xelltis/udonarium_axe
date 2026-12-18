import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BALLOON_SHAPES } from '@axe/domain/chat/balloon-shape';
import type {
  VnBubbleAnimation,
  VnBubbleShape,
  VnEmotionMark,
  VnPortraitEmote,
} from '@axe/domain/visual-novel/vn-emote';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { StagingChoicesComponent } from '@axe/ui/components/staging-choices/staging-choices.component';

@Component({
  imports: [StagingChoicesComponent],
  template: `<ui-staging-choices
    [(shape)]="shape"
    [(bubbleAnimation)]="bubbleAnimation"
    [(portraitEmote)]="portraitEmote"
    [(emotionMark)]="emotionMark"
    [portraitFirst]="portraitFirst()"
    [movesNote]="note()"
  />`,
})
class HostComponent {
  readonly shape = signal<VnBubbleShape>('auto');
  readonly bubbleAnimation = signal<VnBubbleAnimation>('none');
  readonly portraitEmote = signal<VnPortraitEmote>('none');
  readonly emotionMark = signal<VnEmotionMark>('none');
  readonly portraitFirst = signal(false);
  readonly note = signal('');
}

describe('StagingChoicesComponent', () => {
  function make() {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [...TEST_PROVIDERS] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return fixture;
  }

  const rows = (root: HTMLElement) =>
    [...root.querySelectorAll('[data-testid^="staging-"]')].map((row) => row.getAttribute('data-testid'));

  function press(root: HTMLElement, row: string, index: number): void {
    (root.querySelectorAll(`[data-testid="${row}"] button`)[index] as HTMLElement).click();
  }

  it('writes each row’s choice into the input it stands in, and marks the one chosen', () => {
    const fixture = make();
    const root: HTMLElement = fixture.nativeElement;
    press(root, 'staging-portrait-emotes', 1);
    press(root, 'staging-emotion-marks', 1);
    press(root, 'staging-shapes', 2);
    press(root, 'staging-bubble-animations', 3);
    fixture.detectChanges();

    const host = fixture.componentInstance;
    expect([host.portraitEmote(), host.emotionMark(), host.shape(), host.bubbleAnimation()]).toEqual([
      'jump',
      'surprise',
      'shout',
      'pulse',
    ]);
    const jump = root.querySelectorAll('[data-testid="staging-portrait-emotes"] button')[1];
    expect(jump.getAttribute('aria-pressed')).toBe('true');
  });

  it('leaves the shape to the words first of all, on a row of its own over every shape there is', () => {
    const shapes = [...make().nativeElement.querySelectorAll('[data-testid="staging-shapes"] button')] as HTMLElement[];
    expect(shapes).toHaveLength(BALLOON_SHAPES.length + 1);
    expect(shapes[0].getAttribute('aria-pressed')).toBe('true');
    expect(shapes[0].classList).toContain('col-span-4');
    expect(shapes[1].classList).not.toContain('col-span-4');
  });

  it('draws a mark as its glyph', () => {
    const root: HTMLElement = make().nativeElement;
    const marks = [...root.querySelectorAll('[data-testid="staging-emotion-marks"] button')];
    expect(marks.map((button) => button.textContent?.trim()).slice(1)).toEqual([
      '！',
      '？',
      '💢',
      '💧',
      '♥',
      '♪',
      '…',
      '！？',
    ]);
  });

  it('lays the marks out five to a row, so the nine choices take two rows', () => {
    const root: HTMLElement = make().nativeElement;
    const grid = root.querySelector('[data-testid="staging-emotion-marks"]')!;
    expect(grid.classList).toContain('grid-cols-5');
    expect(grid.querySelectorAll('button')).toHaveLength(9);
  });

  it('puts the balloon’s rows first, or the speaker’s where asked', () => {
    const fixture = make();
    const root: HTMLElement = fixture.nativeElement;
    expect(rows(root)).toEqual([
      'staging-shapes',
      'staging-bubble-animations',
      'staging-portrait-emotes',
      'staging-emotion-marks',
    ]);

    fixture.componentInstance.portraitFirst.set(true);
    fixture.detectChanges();
    expect(rows(root)).toEqual([
      'staging-portrait-emotes',
      'staging-emotion-marks',
      'staging-shapes',
      'staging-bubble-animations',
    ]);
  });

  it('says where the balloon moves beside the row for how, and not beside the one for its shape', () => {
    const fixture = make();
    const root: HTMLElement = fixture.nativeElement;
    fixture.componentInstance.note.set('卓の下端とノベルモードで出ます');
    fixture.detectChanges();

    const headOf = (row: string) =>
      root.querySelector(`[data-testid="${row}"]`)?.previousElementSibling?.textContent ?? '';
    expect(headOf('staging-bubble-animations')).toContain('卓の下端とノベルモードで出ます');
    expect(headOf('staging-shapes')).not.toContain('卓の下端とノベルモードで出ます');
  });
});
