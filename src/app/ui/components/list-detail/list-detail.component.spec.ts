import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';
import { UiListDetailComponent } from '@axe/ui/components/list-detail/list-detail.component';

@Component({
  imports: [UiListDetailComponent],
  template: `
    <ui-list-detail #pane [listWidth]="180" [stacked]="stacked()">
      <aside uiList><button type="button" data-testid="pick" (click)="pane.showDetail()">one</button></aside>
      <main uiDetail>the one chosen</main>
    </ui-list-detail>
  `,
})
class HostComponent {
  readonly pane = viewChild.required(UiListDetailComponent);
  readonly stacked = signal(false);
}

describe('UiListDetailComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const find = (testId: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${testId}"]`)!;
  const hiddenWhereNarrow = (testId: string) => find(testId).classList.contains('narrow:hidden');

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslocoTesting()] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('stands the list beside the detail as wide as asked, and both narrow, the list first', () => {
    expect(find('list-detail').style.getPropertyValue('--list-detail-width')).toBe('180px');
    expect(find('list-detail').classList).toContain('narrow:grid-cols-1');
    expect(find('list-detail-list').querySelector('aside')).not.toBeNull();
    expect(find('list-detail-detail').querySelector('main')).not.toBeNull();
    expect(hiddenWhereNarrow('list-detail-list')).toBe(false);
    expect(hiddenWhereNarrow('list-detail-detail')).toBe(true);
  });

  it('shows the detail narrow once one is chosen in the list, and the list again from the button back', () => {
    find('pick').click();
    fixture.detectChanges();
    expect(hiddenWhereNarrow('list-detail-list')).toBe(true);
    expect(hiddenWhereNarrow('list-detail-detail')).toBe(false);

    find('list-detail-back').click();
    fixture.detectChanges();
    expect(hiddenWhereNarrow('list-detail-list')).toBe(false);
    expect(hiddenWhereNarrow('list-detail-detail')).toBe(true);
  });

  it('lays the list over the detail when stacked, both shown narrow as well, with no button back', () => {
    fixture.componentInstance.stacked.set(true);
    fixture.detectChanges();

    expect(find('list-detail').classList).toContain('grid-rows-[auto_minmax(0,1fr)]');
    expect(hiddenWhereNarrow('list-detail-list')).toBe(false);
    expect(hiddenWhereNarrow('list-detail-detail')).toBe(false);
    expect(find('list-detail-back').classList).not.toContain('narrow:flex');
  });

  it('draws the button back only where the panel is narrow', () => {
    expect([...find('list-detail-back').classList]).toEqual(expect.arrayContaining(['hidden', 'narrow:flex']));
    expect(find('list-detail-back').textContent).toContain('戻る');
  });
});
