import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { FloorPictureComponent } from '@axe/features/tabletop/floor-picture/floor-picture.component';
import { FloorPictureMenuService } from '@axe/features/tabletop/floor-picture/floor-picture-menu.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('FloorPictureComponent', () => {
  let fixture: ComponentFixture<FloorPictureComponent>;
  let table: GameTable;
  let picture: FloorPicture;
  const open = vi.fn();

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FloorPictureComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    TestBed.overrideProvider(FloorPictureMenuService, { useValue: { open } });
    table = new GameTable();
    table.gridSize = 50;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    picture = FloorPicture.create('地図', 'map', 4, 2);
    picture.location = { name: 'table', x: 112, y: 38 };
    table.appendChild(picture);
    fixture = TestBed.createComponent(FloorPictureComponent);
    fixture.componentRef.setInput('picture', picture);
    fixture.detectChanges();
  });

  afterEach(() => {
    table.destroy();
    open.mockClear();
  });

  it('is found by the picture it lays, and opens the picture’s menu on a right click', () => {
    const host = fixture.nativeElement as HTMLElement;

    host.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    expect(host.getAttribute('data-object-id')).toBe(picture.identifier);
    expect(open).toHaveBeenCalledWith(picture);
  });

  it('is moved over the floor alone, by its size on the table', () => {
    const option = fixture.componentInstance.movableOption();

    expect(option.floorOnly).toBe(true);
    expect(option.footprint?.()).toEqual({ width: 200, height: 100 });
  });

  it('puts its corner on a crossing of a square grid when let go of, and leaves it where it is on hexes', () => {
    const option = fixture.componentInstance.movableOption();

    expect(option.snapToSquare?.({ x: 112, y: 38 })).toEqual({ x: 100, y: 50 });

    table.gridType = GridType.HEX_VERTICAL;
    expect(option.snapToSquare?.({ x: 112, y: 38 })).toEqual({ x: 112, y: 38 });
  });

  it('shows no name or detail of its own when the pointer rests on it', () => {
    expect((fixture.nativeElement as HTMLElement).querySelector('[apptooltip], [data-tooltip]')).toBeNull();
  });
});
