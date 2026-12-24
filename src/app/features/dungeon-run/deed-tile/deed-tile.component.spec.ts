import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import {
  DeedPeekComponent,
  type PeekPlace,
  peekPlaceFor,
} from '@axe/features/dungeon-run/deed-tile/deed-peek.component';
import { DeedTileComponent } from '@axe/features/dungeon-run/deed-tile/deed-tile.component';

@Component({
  selector: 'one-tile',
  imports: [DeedTileComponent, DeedPeekComponent],
  template: `
    <button
      deedTile
      name="隠れる"
      picture="hide.webp"
      [isUp]="isUp()"
      [isStruck]="isStruck()"
      (focus)="come($event)"
      (pointerenter)="come($event)"
    >
      <b onPicture>2</b>
      <span>暗がりで</span>
    </button>
    @if (place(); as place) {
      <deed-peek name="隠れる" [lines]="['隠密', '難易度15']" [place]="place" />
    }
  `,
})
class OneTileComponent {
  readonly isUp = signal(false);
  readonly isStruck = signal(false);
  readonly place = signal<PeekPlace | null>(null);
  readonly range = { left: 100, right: 900 };

  come(event: PointerEvent | FocusEvent): void {
    this.place.set(peekPlaceFor(event, this.range));
  }
}

describe('a tile of something to do', () => {
  let fixture: ComponentFixture<OneTileComponent>;
  const button = () => fixture.nativeElement.querySelector('button') as HTMLButtonElement;
  const told = () => fixture.nativeElement.querySelector('[role="tooltip"]') as HTMLElement | null;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [OneTileComponent] });
    fixture = TestBed.createComponent(OneTileComponent);
    fixture.detectChanges();
  });

  it('is a picture with its name under it, what is marked so laid over the picture, and the rest under the name', () => {
    expect(button().type).toBe('button');
    expect(button().querySelector('img')!.getAttribute('src')).toBe('hide.webp');
    const [picture, name, rest] = [...button().children];
    expect([picture, name, rest].map((one) => one.textContent!.trim())).toEqual(['2', '隠れる', '暗がりで']);
    expect(name.getAttribute('data-testid')).toBe('deed-name');
  });

  it('stands out once it has been taken up, and only then', () => {
    expect(button().className).not.toContain('text-[#ffd166]');
    fixture.componentInstance.isUp.set(true);
    fixture.detectChanges();
    expect(button().className).toContain('text-[#ffd166]');
  });

  it('has its name struck through while what it is struck with is out of hand, and only then', () => {
    const name = () => fixture.nativeElement.querySelector('[data-testid="deed-name"]') as HTMLElement;
    expect(name().classList.contains('line-through')).toBe(false);
    fixture.componentInstance.isStruck.set(true);
    fixture.detectChanges();
    expect(name().classList.contains('line-through')).toBe(true);
  });

  it('is told of as a mouse comes over it, over the middle of it and within the table’s part of the screen', () => {
    const stands = (left: number) =>
      vi.spyOn(button(), 'getBoundingClientRect').mockReturnValue({ left, top: 500, width: 64 } as DOMRect);
    const tops = [400, 100, 880].map((left) => {
      stands(left);
      button().dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
      fixture.detectChanges();
      return [told()!.style.left, told()!.style.top];
    });
    expect(tops).toEqual([
      ['320px', '492px'],
      ['108px', '492px'],
      ['668px', '492px'],
    ]);
    expect([...told()!.children].map((one) => one.textContent!.trim())).toEqual(['隠れる', '隠密', '難易度15']);
  });

  it('is told of under it where what is told is taller than there is room for above', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120);
    const tops = [500, 60].map((top) => {
      const at = { left: 400, top, bottom: top + 80, width: 64 } as DOMRect;
      vi.spyOn(button(), 'getBoundingClientRect').mockReturnValue(at);
      button().dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
      fixture.detectChanges();
      return [told()!.style.top, told()!.classList.contains('-translate-y-full')];
    });
    expect(tops).toEqual([
      ['492px', true],
      ['148px', false],
    ]);
  });

  it('is not told of under a finger, nor for the focus a press has put on it', () => {
    button().dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
    const matches = vi.spyOn(button(), 'matches').mockReturnValue(false);
    button().dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    expect(told()).toBeNull();

    matches.mockReturnValue(true);
    button().dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    expect(matches).toHaveBeenCalledWith(':focus-visible');
    expect(told()).not.toBeNull();
  });
});
