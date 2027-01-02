import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FloorCanvasesService } from '@axe/application/tabletop/floor-canvases.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { TableTriggerOverlayComponent } from '@axe/features/tabletop/table-trigger-overlay/table-trigger-overlay.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { layUpperFloor } from '@axe/testing/upper-storey';
import { Z_OFFSET_MASK_PX } from '@axe/ui/tabletop/z-offset';

describe('TableTriggerOverlayComponent', () => {
  let fixture: ComponentFixture<TableTriggerOverlayComponent>;
  let table: GameTable;

  const canvas = () => fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement | null;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TableTriggerOverlayComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    PeerCursor.createMyCursor();
    table = new GameTable();
    table.width = 10;
    table.height = 10;
    table.gridSize = 50;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    fixture = TestBed.createComponent(TableTriggerOverlayComponent);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function trap(open: boolean): TableTrigger {
    const trigger = new TableTrigger();
    trigger.col = 2;
    trigger.row = 2;
    trigger.open = open;
    trigger.initialize();
    table.appendChild(trigger);
    return trigger;
  }

  it('draws nothing on a table nobody has trapped', () => {
    fixture.detectChanges();

    expect(canvas()).toBeNull();
  });

  it('draws ground the room was meant to see, whoever is looking', () => {
    PeerCursor.myCursor.role = PeerRole.Player;
    trap(true);

    fixture.detectChanges();

    expect(canvas()).not.toBeNull();
  });

  it('draws the ground of its own storey alone, level at the height of the floor of that', () => {
    layUpperFloor(table, { col: 0, row: 0, width: 10, height: 10 });
    const upstairs = trap(true);
    upstairs.storey = '2';
    fixture.detectChanges();
    expect(canvas()).toBeNull();

    fixture.componentRef.setInput('storey', 2);
    fixture.detectChanges();
    expect(canvas()!.style.transform).toBe(`translateZ(${100 + Z_OFFSET_MASK_PX}px)`);
    const [laid] = TestBed.inject(FloorCanvasesService).all();
    expect(laid).toMatchObject({ id: 'trigger-2', heightPx: 100 + Z_OFFSET_MASK_PX, isLevel: true });
  });

  it("keeps a hidden trap off every screen but the master's", () => {
    PeerCursor.myCursor.role = PeerRole.Player;
    trap(false);

    fixture.detectChanges();

    expect(canvas()).toBeNull();
  });

  it.each([
    [['heard'], false],
    [['press', 'heard'], true],
  ] as const)('says ground worked by %j is pressed by a click where a hand may press it: %s', (when, isSaid) => {
    const trigger = trap(true);
    trigger.moment = 'press';
    const held = new BoardSwitch();
    held.initialize();
    held.write({ ...held.def, when: [...when] });
    trigger.appendChild(held);

    expect(fixture.componentInstance['view']().map(({ effect }) => effect !== '')).toEqual([isSaid]);
  });

  it('shows the master what the room cannot see', () => {
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    trap(false);

    fixture.detectChanges();

    expect(canvas()).not.toBeNull();
  });
});
