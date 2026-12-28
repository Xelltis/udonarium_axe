import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SliderFillDirective } from '@axe/ui/directives/slider-fill.directive';

@Component({
  imports: [SliderFillDirective],
  template: `<input type="range" [min]="min()" [max]="max()" [value]="value()" [appSliderFill]="value()" />`,
})
class HostComponent {
  readonly min = signal<number | string>(0);
  readonly max = signal<number | string>(20);
  readonly value = signal<number | string | null>(12);
}

describe('SliderFillDirective', () => {
  let fixture: ComponentFixture<HostComponent>;

  const filled = () => {
    fixture.detectChanges();
    const { style } = (fixture.nativeElement as HTMLElement).querySelector('input')!;
    return ['--min', '--max', '--val'].map((name) => style.getPropertyValue(name));
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
  });

  it('fills the slider over the span it runs, up to the value', () => {
    expect(filled()).toEqual(['0', '20', '12']);
  });

  it('follows the value and both ends of the span as they change', () => {
    filled();
    fixture.componentInstance.min.set(-5);
    fixture.componentInstance.max.set(400);
    fixture.componentInstance.value.set('202');

    expect(filled()).toEqual(['-5', '400', '202']);
  });

  it('fills none of it for a value that is no number, and never writes one as it was sent', () => {
    fixture.componentInstance.min.set(3);
    for (const value of ['', null, '多い', '5;color:red']) {
      fixture.componentInstance.value.set(value);
      expect(filled()).toEqual(['3', '20', '3']);
    }
  });

  it('takes the ends a slider falls back to where its own are no numbers', () => {
    fixture.componentInstance.min.set('');
    fixture.componentInstance.max.set('10;color:red');

    expect(filled()).toEqual(['0', '100', '12']);
  });
});
