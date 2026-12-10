import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';
import { LIST_DETAIL_LEAST_PX, UiListDetailComponent } from '@axe/ui/components/list-detail/list-detail.component';
import { PanelBody } from '@axe/ui/components/ui-panel/panel-body';

@Component({
  imports: [UiListDetailComponent],
  template: `
    <ui-list-detail #pane [listWidth]="180" [detailLeast]="detailLeast()" [stacked]="stacked()">
      <aside uiList><button type="button" data-testid="pick" (click)="pane.showDetail()">one</button></aside>
      <main uiDetail>the one chosen</main>
    </ui-list-detail>
  `,
})
class HostComponent {
  readonly pane = viewChild.required(UiListDetailComponent);
  readonly stacked = signal(false);
  readonly detailLeast = signal(LIST_DETAIL_LEAST_PX);
}

describe('UiListDetailComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const find = (testId: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${testId}"]`)!;
  const hiddenWhereNarrow = (testId: string) => find(testId).classList.contains('narrow:hidden');

  let asked: number[];
  let released: number[];

  beforeEach(() => {
    asked = [];
    released = [];
    const body = {
      fit: signal({ narrow: false, low: false }),
      askNarrowBelow: (width: number) => {
        asked.push(width);
        return () => released.push(width);
      },
    };
    TestBed.configureTestingModule({ providers: [provideTranslocoTesting(), { provide: PanelBody, useValue: body }] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('asks the panel to be laid out narrow below the width the list and the least detail stand in together', () => {
    expect(asked).toEqual([180 + LIST_DETAIL_LEAST_PX]);

    fixture.componentInstance.detailLeast.set(430);
    fixture.detectChanges();

    expect(asked).toEqual([180 + LIST_DETAIL_LEAST_PX, 610]);
    expect(released).toEqual([180 + LIST_DETAIL_LEAST_PX]);
  });

  it('asks for no width of its own once the list is laid over the detail, and gives the ask back as it goes', () => {
    fixture.componentInstance.stacked.set(true);
    fixture.detectChanges();

    expect(asked.at(-1)).toBe(0);

    fixture.destroy();

    expect(released.at(-1)).toBe(0);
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

  it('draws no line at the right of the list where it stands alone, narrow or stacked', () => {
    expect(find('list-detail-list').classList).toContain('narrow:*:border-r-0');

    fixture.componentInstance.stacked.set(true);
    fixture.detectChanges();

    expect(find('list-detail-list').classList).toContain('*:border-r-0');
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
