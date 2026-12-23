import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { CastPlaceSettingsComponent } from '@axe/features/tabletop/cast-place/cast-place-settings.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('CastPlaceSettingsComponent', () => {
  let fixture: ComponentFixture<CastPlaceSettingsComponent>;
  let bench: WhiteBoard;
  let table: GameTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [CastPlaceSettingsComponent], providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    bench = WhiteBoard.create('bench', 10, 1, 0.16);
    bench.place = 'bench';
    bench.location = { name: 'table', x: 0, y: 1000 };
    table.appendChild(bench);
    fixture = TestBed.createComponent(CastPlaceSettingsComponent);
    fixture.componentInstance.bindTo(bench);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function held<T extends HTMLElement>(testId: string): T | null {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${testId}"]`);
  }

  function type(testId: string, value: string): void {
    const field = held<HTMLInputElement>(testId)!;
    field.value = value;
    field.dispatchEvent(new Event('change'));
  }

  it('takes in players’ characters alone, the master’s alone, or anybody again', () => {
    held('cast-place-takes-npc')!.click();
    expect(bench.benchTakes).toBe('npc');

    held('cast-place-takes-any')!.click();
    expect(bench.benchTakes).toBe('');
  });

  it('remembers how deep a bench is made, being as deep as that however few wait on it', () => {
    type('cast-place-depth', '3');

    expect([bench.height, bench.benchRows]).toEqual([3, '3']);
    expect([bench.location.x, bench.location.y]).toEqual([0, 1000]);
  });

  it('keeps to a size a place can have', () => {
    type('cast-place-width', '0');
    type('cast-place-depth', '500');

    expect([bench.width, bench.height]).toEqual([1, 20]);
  });

  it('lets only the master say who sees a bench', () => {
    const master = vi.spyOn(TestBed.inject(RolePermissionService), 'isGameMaster').mockReturnValue(false);
    expect(held('cast-place-seen-master')).toBeNull();

    master.mockReturnValue(true);
    fixture = TestBed.createComponent(CastPlaceSettingsComponent);
    fixture.componentInstance.bindTo(bench);
    held('cast-place-seen-master')!.click();

    expect(bench.benchSeenBy).toBe('gm');
  });

  it('sets a place on every table and back from its box, for a seat that may change the tables alone', () => {
    const tables = vi.spyOn(TestBed.inject(RolePermissionService), 'canEditBoard').mockReturnValue(true);
    held<HTMLInputElement>('cast-place-every-table')!.click();
    expect(bench.standsOnEveryTable).toBe(true);
    expect(held<HTMLInputElement>('cast-place-every-table')!.checked).toBe(true);

    held<HTMLInputElement>('cast-place-every-table')!.click();
    expect(bench.standsOnEveryTable).toBe(false);

    tables.mockReturnValue(false);
    fixture = TestBed.createComponent(CastPlaceSettingsComponent);
    fixture.componentInstance.bindTo(bench);
    const box = held<HTMLInputElement>('cast-place-every-table')!;
    expect(box.disabled).toBe(true);
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(bench.standsOnEveryTable).toBe(false);
  });

  it('asks nothing of a stage about who waits on it', () => {
    bench.place = 'stage';

    expect(held('cast-place-takes-any')).toBeNull();
    expect(held('cast-place-seen-master')).toBeNull();
    expect(held('cast-place-width')).not.toBeNull();
  });
});
