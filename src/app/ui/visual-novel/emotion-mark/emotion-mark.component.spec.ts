import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EMOTION_MARK_RISE_PX, SHOCK_MARK_RISE_PX } from '@axe/domain/visual-novel/vn-balloon-reach';
import type { VnEmotionMark } from '@axe/domain/visual-novel/vn-emote';
import { EmotionMarkComponent } from '@axe/ui/visual-novel/emotion-mark/emotion-mark.component';
import { vnEmotionMarkLook } from '@axe/ui/visual-novel/vn-emote-look';

@Component({
  selector: 'ui-spec-emotion-mark',
  template: `<ui-emotion-mark [look]="look()" [size]="size()" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EmotionMarkComponent],
})
class MarkHostComponent {
  readonly look = signal(vnEmotionMarkLook('surprise')!);
  readonly size = signal<'lg' | 'md'>('lg');
  readonly mark = viewChild.required(EmotionMarkComponent);
}

describe('EmotionMarkComponent', () => {
  function draw(mark: VnEmotionMark, size: 'lg' | 'md' = 'lg') {
    const fixture = TestBed.createComponent(MarkHostComponent);
    fixture.componentInstance.look.set(vnEmotionMarkLook(mark)!);
    fixture.componentInstance.size.set(size);
    fixture.detectChanges();
    return { root: fixture.nativeElement as HTMLElement, mark: fixture.componentInstance.mark() };
  }

  it('writes a mark as its glyph in its colour, popping in', () => {
    const { root } = draw('anger');
    const glyph = root.querySelector('ui-emotion-mark span')!;
    expect(glyph.textContent).toBe('💢');
    expect(glyph.classList).toContain('text-red-600');
    expect(glyph.classList).toContain('animate-vn-mark-in');
    expect(root.querySelector('[data-testid="emotion-mark-shock"]')).toBeNull();
  });

  it('draws the sudden ！？ as a picture that slams in, with no letters', () => {
    const { root } = draw('shock');
    const picture = root.querySelector('[data-testid="emotion-mark-shock"]')!;
    expect(picture.tagName.toLowerCase()).toBe('svg');
    expect(picture.classList).toContain('animate-vn-shock-in');
    expect(root.querySelector('ui-emotion-mark span')).toBeNull();
    expect(root.textContent?.trim()).toBe('');
  });

  it('draws the ！？ smaller over the reading window than over a balloon', () => {
    const large = draw('shock', 'lg').root.querySelector('[data-testid="emotion-mark-shock"]')!;
    const medium = draw('shock', 'md').root.querySelector('[data-testid="emotion-mark-shock"]')!;
    expect(large.classList).toContain('w-[5.5rem]');
    expect(medium.classList).toContain('w-[4.5rem]');
  });

  it('tells the balloon it stands on that the ！？ rises further over it than a glyph does', () => {
    expect(draw('heart').mark.rise()).toBe(EMOTION_MARK_RISE_PX);
    expect(draw('shock').mark.rise()).toBe(SHOCK_MARK_RISE_PX);
    expect(SHOCK_MARK_RISE_PX).toBeGreaterThan(EMOTION_MARK_RISE_PX);
  });

  it('is left out of what is read aloud', () => {
    expect(draw('shock').root.querySelector('ui-emotion-mark')!.getAttribute('aria-hidden')).toBe('true');
  });
});
