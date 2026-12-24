import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FadedEndsDirective } from '@axe/ui/directives/faded-ends.directive';

@Component({
  imports: [FadedEndsDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div [appFadedEnds]="held()" [fadesEnds]="slides()"></div>`,
})
class HostComponent {
  readonly held = signal(0);
  readonly slides = signal(true);
}

describe('FadedEndsDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let row: HTMLElement;
  let size: { scrollWidth: number; clientWidth: number };

  beforeEach(async () => {
    size = { scrollWidth: 500, clientWidth: 200 };
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    row = fixture.nativeElement.querySelector('div');
    Object.defineProperties(row, {
      scrollWidth: { get: () => size.scrollWidth },
      clientWidth: { get: () => size.clientWidth },
    });
    await fixture.whenStable();
  });

  /** Which ends of the row are faded. */
  const faded = (): string[] => {
    const mask = row.style.maskImage;
    return [
      ...(/right, transparent/.test(mask) ? ['before'] : []),
      ...(/, transparent\)$/.test(mask) ? ['after'] : []),
    ];
  };

  function slideTo(left: number): void {
    row.scrollLeft = left;
    row.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
  }

  it('fades each end there is more past, as the row is slid along', () => {
    expect(faded()).toEqual(['after']);
    slideTo(120);
    expect(faded()).toEqual(['before', 'after']);
    slideTo(300);
    expect(faded()).toEqual(['before']);
  });

  it('fades neither where all of it is to be seen, and measures it anew as what it holds changes', async () => {
    size = { scrollWidth: 200, clientWidth: 200 };
    fixture.componentInstance.held.set(1);
    await fixture.whenStable();
    expect(faded()).toEqual([]);
    size = { scrollWidth: 260, clientWidth: 200 };
    fixture.componentInstance.held.set(2);
    await fixture.whenStable();
    expect(faded()).toEqual(['after']);
  });

  it('fades the top and the foot of one that scrolls up and down, and tells which way it goes on', async () => {
    const told = () => [row.dataset['goesOn'], row.style.maskImage.includes('to bottom')];
    expect(told()).toEqual(['x', false]);
    size = { scrollWidth: 200, clientWidth: 200 };
    Object.defineProperties(row, { scrollHeight: { value: 900 }, clientHeight: { value: 300 } });
    fixture.componentInstance.held.set(1);
    await fixture.whenStable();
    expect(told()).toEqual([undefined, false]);
    row.style.overflowY = 'auto';
    fixture.componentInstance.held.set(2);
    await fixture.whenStable();
    expect(told()).toEqual(['y', true]);
  });

  it('fades neither of a row laid out whole', async () => {
    fixture.componentInstance.slides.set(false);
    await fixture.whenStable();
    expect(faded()).toEqual([]);
  });
});
