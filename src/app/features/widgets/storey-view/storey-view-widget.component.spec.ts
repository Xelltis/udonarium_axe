import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { StoreyViewWidgetComponent } from '@axe/features/widgets/storey-view/storey-view-widget.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { layUpperFloor } from '@axe/testing/upper-storey';

describe('StoreyViewWidgetComponent', () => {
  let fixture: ComponentFixture<StoreyViewWidgetComponent>;
  let view: StoreyViewService;
  const isPhone = signal(false);

  const buttons = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button')];
  const press = (id: string) => {
    buttons()
      .find((button) => button.dataset['testid'] === `storey-view-${id}`)!
      .click();
    fixture.detectChanges();
  };
  const lit = () => buttons().filter((button) => button.getAttribute('aria-pressed') === 'true');

  beforeEach(() => {
    localStorage.clear();
    isPhone.set(false);
    TestBed.configureTestingModule({ imports: [StoreyViewWidgetComponent], providers: [...TEST_PROVIDERS] });
    Object.assign(TestBed.inject(MobileLayoutService), { isActive: isPhone });
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    layUpperFloor(table, { col: 0, row: 0, width: 5, height: 5 });
    layUpperFloor(table, { col: 0, row: 0, width: 5, height: 5 }, 3);
    view = TestBed.inject(StoreyViewService);
    fixture = TestBed.createComponent(StoreyViewWidgetComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('offers to go by the piece, and each storey with the topmost first', () => {
    expect(buttons().map((button) => button.dataset['testid'])).toEqual([
      'storey-view-auto',
      'storey-view-3',
      'storey-view-2',
      'storey-view-1',
    ]);
    expect(lit().map((button) => button.dataset['testid'])).toEqual(['storey-view-auto']);
  });

  it('shows the storey pressed, and goes by the piece again', () => {
    press('1');
    expect([view.shown(), lit()[0].dataset['testid']]).toEqual([1, 'storey-view-1']);

    press('auto');
    expect([view.shown(), view.choice()]).toEqual([3, 'auto']);
  });

  it('is one line without its title on a phone, whose table is small', () => {
    const title = () => (fixture.nativeElement as HTMLElement).querySelectorAll('[role="group"] > span').length;
    expect(title()).toBe(1);

    isPhone.set(true);
    fixture.detectChanges();

    expect(title()).toBe(0);
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="group"]')!.classList).toContain('flex-row');
    expect(buttons()).toHaveLength(4);
  });
});
