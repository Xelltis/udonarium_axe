import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { StaysInViewDirective } from '@axe/ui/directives/stays-in-view.directive';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<div appStaysInView></div>',
  imports: [StaysInViewDirective],
})
class HostComponent {}

describe('StaysInViewDirective', () => {
  let rect: { left: number; right: number };
  const wide = window.innerWidth;

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => rect as DOMRect);
  });
  afterEach(() => {
    window.innerWidth = wide;
    vi.restoreAllMocks();
  });

  function shiftOf(left: number, right: number, innerWidth: number): string {
    rect = { left, right };
    window.innerWidth = innerWidth;
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const { translate } = (fixture.nativeElement as HTMLElement).querySelector('div')!.style;
    fixture.destroy();
    return translate;
  }

  it('leaves what fits where it is, and moves over what runs past either side', () => {
    expect(shiftOf(100, 420, 1280)).toBe('');
    expect(shiftOf(-197, 97, 360)).toBe('205px 0');
    expect(shiftOf(200, 420, 360)).toBe('-68px 0');
  });

  it('shows the beginning of what is wider than the window', () => {
    expect(shiftOf(-20, 400, 360)).toBe('28px 0');
  });

  it('is placed again as the window is resized, and no longer once it is gone', () => {
    rect = { left: 100, right: 420 };
    window.innerWidth = 1280;
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const { style } = (fixture.nativeElement as HTMLElement).querySelector('div')!;
    window.innerWidth = 360;
    window.dispatchEvent(new Event('resize'));
    expect(style.translate).toBe('-68px 0');
    fixture.destroy();
    window.innerWidth = 1280;
    window.dispatchEvent(new Event('resize'));
    expect(style.translate).toBe('-68px 0');
  });
});
