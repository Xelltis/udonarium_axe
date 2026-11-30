import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiEmptyActionComponent } from '@axe/ui/components/empty-state/empty-action.component';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';

@Component({
  imports: [UiEmptyStateComponent, UiEmptyActionComponent],
  template: `
    <ui-empty-state class="flex-1" icon="inbox" [message]="'空です'" [hint]="hint()" [dense]="dense()">
      @if (mayAct()) {
        <ui-empty-action icon="add" label="作る" [primary]="true" testId="make" (press)="made.set(made() + 1)" />
        <ui-empty-action icon="download" label="取り込む" [disabled]="true" testId="take" />
      }
    </ui-empty-state>
  `,
})
class HostComponent {
  readonly hint = signal('');
  readonly dense = signal(false);
  readonly mayAct = signal(true);
  readonly made = signal(0);
}

describe('UiEmptyStateComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let root: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  const box = () => root.querySelector<HTMLElement>('ui-empty-state')!;

  it('writes the sentence under its mark, and keeps the room its panel gave it', () => {
    expect(box().querySelector('[data-testid="empty-state-message"]')?.textContent).toBe('空です');
    expect(box().querySelector('i')?.textContent).toBe('inbox');
    expect(box().classList).toContain('flex-1');
  });

  it('writes a word on how the list is filled only where there is one', () => {
    expect(box().querySelector('[data-testid="empty-state-hint"]')).toBeNull();

    fixture.componentInstance.hint.set('卓に置くと並びます');
    fixture.detectChanges();

    expect(box().querySelector('[data-testid="empty-state-hint"]')?.textContent).toBe('卓に置くと並びます');
  });

  it('is drawn close and without its mark where it is a small part of its panel', () => {
    fixture.componentInstance.dense.set(true);
    fixture.detectChanges();

    expect(box().querySelector('i.text-\\[36px\\]\\!')).toBeNull();
    expect(box().classList).toContain('py-3');
    expect(box().classList).not.toContain('py-6');
  });

  it('offers the next things to do, the first filled for white lettering and the rest outlined', () => {
    const make = root.querySelector<HTMLButtonElement>('[data-testid="make"]')!;
    const take = root.querySelector<HTMLButtonElement>('[data-testid="take"]')!;

    expect(make.textContent).toContain('作る');
    expect(make.classList).toContain('bg-ui-accent-solid');
    expect(make.classList).toContain('text-white');
    expect(take.classList).toContain('bg-transparent');
    expect(take.classList).not.toContain('text-white');
  });

  it('does what a button is for when it is pressed, and nothing for one that cannot be', () => {
    root.querySelector<HTMLButtonElement>('[data-testid="make"]')!.click();
    root.querySelector<HTMLButtonElement>('[data-testid="take"]')!.click();

    expect(fixture.componentInstance.made()).toBe(1);
  });

  it('offers nothing to a seat that may do none of it', () => {
    fixture.componentInstance.mayAct.set(false);
    fixture.detectChanges();

    expect(root.querySelectorAll('button')).toHaveLength(0);
  });
});
