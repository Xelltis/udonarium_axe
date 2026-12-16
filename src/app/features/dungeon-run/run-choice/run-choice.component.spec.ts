import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RunChoiceComponent } from '@axe/features/dungeon-run/run-choice/run-choice.component';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RunChoiceComponent],
  template: `
    <run-choice
      labelKey="feature.dungeonRun.setup.floor"
      testIdPrefix="floor"
      [options]="options"
      [value]="value()"
      [disabled]="disabled()"
      (chosen)="sent.push($event)"
    />
  `,
})
class HostComponent {
  readonly options = [
    { value: 1, label: '1' },
    { value: 2, labelKey: 'feature.dungeonRun.grade.low' },
  ];
  readonly value = signal(1);
  readonly disabled = signal(false);
  readonly sent: number[] = [];
}

describe('RunChoiceComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [...provideTranslocoTesting()] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  function button(value: number): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="floor-${value}"]`)!;
  }

  it('says what is being chosen and which is, by words of its own or of the translations', () => {
    const group = (fixture.nativeElement as HTMLElement).querySelector('[role="group"]')!;
    const label = group.ownerDocument.getElementById(group.getAttribute('aria-labelledby')!);
    expect(label?.textContent).toBe('始める階');
    expect([button(1).textContent?.trim(), button(2).textContent?.trim()]).toEqual(['1', '低']);
    expect([1, 2].map((value) => button(value).getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });

  it('sends what is pressed, unless it is the one chosen already or nothing may be', () => {
    button(1).click();
    expect(fixture.componentInstance.sent).toEqual([]);
    button(2).click();
    expect(fixture.componentInstance.sent).toEqual([2]);

    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();
    button(2).click();
    expect(fixture.componentInstance.sent).toEqual([2]);
  });
});
