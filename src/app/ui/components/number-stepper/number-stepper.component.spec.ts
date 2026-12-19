import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';
import { UiNumberStepperComponent } from '@axe/ui/components/number-stepper/number-stepper.component';

@Component({
  imports: [UiNumberStepperComponent],
  template: `<ui-number-stepper
    testIdPrefix="level"
    what="Level"
    [(value)]="value"
    [min]="1"
    [max]="20"
    [disabled]="disabled()"
  />`,
})
class HostComponent {
  readonly value = signal(1);
  readonly disabled = signal(false);
}

describe('UiNumberStepperComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  const part = <T extends HTMLElement = HTMLButtonElement>(name: string): T =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="level-${name}"]`)!;

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function type(value: string): Promise<void> {
    const field = part<HTMLInputElement>('number');
    field.value = value;
    field.dispatchEvent(new Event('change'));
    await settle();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [...provideTranslocoTesting()] });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    await settle();
  });

  it('takes one off and adds one, never past its bounds', async () => {
    expect(part('fewer').disabled).toBe(true);
    part('more').click();
    part('more').click();
    await settle();
    expect([host.value(), part<HTMLInputElement>('number').value]).toEqual([3, '3']);
    part('fewer').click();
    await settle();
    expect(host.value()).toBe(2);
    host.value.set(20);
    await settle();
    expect([part('more').disabled, part('fewer').disabled]).toEqual([true, false]);
  });

  it('takes a number typed in, brought within its bounds, and keeps what it had for anything else', async () => {
    await type('12');
    expect(host.value()).toBe(12);
    await type('99');
    expect([host.value(), part<HTMLInputElement>('number').value]).toEqual([20, '20']);
    await type('-3');
    expect(host.value()).toBe(1);
    await type('');
    expect([host.value(), part<HTMLInputElement>('number').value]).toEqual([1, '1']);
    await type('4.6');
    expect(host.value()).toBe(5);
  });

  it('refuses every part while it is disabled', async () => {
    host.value.set(5);
    host.disabled.set(true);
    await settle();
    expect(['fewer', 'number', 'more'].map((name) => part<HTMLInputElement>(name).disabled)).toEqual([
      true,
      true,
      true,
    ]);
  });
});
