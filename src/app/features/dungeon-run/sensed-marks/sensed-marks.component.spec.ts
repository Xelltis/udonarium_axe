import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { type FoundHere, type SensedPiece, SensedService } from '@axe/application/adventure/sensed.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Matrix3D } from '@axe/core/transform/matrix-3d';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { SensedMarksComponent } from '@axe/features/dungeon-run/sensed-marks/sensed-marks.component';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('SensedMarksComponent', () => {
  const sensed = signal<readonly SensedPiece[]>([]);
  const found = signal<readonly FoundHere[]>([]);
  let fixture: ComponentFixture<SensedMarksComponent>;
  let floor: LittleFloor;
  let store: ObjectStore;

  beforeEach(() => {
    sensed.set([]);
    found.set([]);
    TestBed.configureTestingModule({
      imports: [SensedMarksComponent],
      providers: [...ADVENTURE_PROVIDERS, { provide: SensedService, useValue: { sensed, found } }],
    });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    vi.spyOn(TestBed.inject(TableCameraService), 'sceneMatrix').mockReturnValue(new Matrix3D().identity());
    floor = littleFloor(['a.Z.G']);
    fixture = TestBed.createComponent(SensedMarksComponent);
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const marks = () => [...fixture.nativeElement.querySelectorAll('[data-testid="sensed-mark"]')] as HTMLElement[];
  const told = () =>
    marks().map(({ style, textContent }) => [style.left, style.top, textContent!.replace('sensors', '').trim()]);

  it('rings the middle of where each stands, and says of what sort it is where that is known, never its name', () => {
    sensed.set([{ piece: floor.piece('Z'), type: 'undead' }, { piece: floor.piece('G') }]);
    fixture.detectChanges();
    expect(told()).toEqual([
      ['125px', '10px', 'アンデッドの気配'],
      ['225px', '10px', '何かの気配'],
    ]);
  });

  it('rings each thing a spell finds, with what it is, and nothing it only tells the way to or that it is about', () => {
    const spot = { cells: [1] };
    found.set([
      { key: 'm', finding: { by: 'detect-magic', sort: 'magic', cells: [1], spot }, x: 75, y: 25 },
      { key: 'p', finding: { by: 'detect-poison', sort: 'poison', cells: [1], spot }, what: '毒矢の罠', x: 125, y: 25 },
      { key: 'h', finding: { by: 'detect-evil', sort: 'hallowed', cells: [1], spot }, x: 175, y: 25 },
      { key: 'a', finding: { by: 'detect-magic', sort: 'magic' } },
      { key: 'w', finding: { by: 'locate-object', of: 'lever', way: 'north', feet: 5 }, what: 'レバー' },
    ]);
    fixture.detectChanges();
    expect(marks().map((one) => [one.style.left, one.textContent!.trim().replace(/\s+/g, ' ')])).toEqual([
      ['75px', 'auto_awesome魔法を帯びている'],
      ['125px', 'science毒：毒矢の罠'],
      ['175px', 'church魔法で清められている'],
    ]);
  });

  it('marks nothing where nobody senses anything', () => {
    fixture.detectChanges();
    expect(marks()).toEqual([]);
  });

  it('marks nothing off the part of the screen the table is drawn in', () => {
    const range = { left: 150, top: 0, right: 1000, bottom: 1000, width: 850, height: 1000 };
    vi.spyOn(TestBed.inject(PanelDockService), 'tableRange').mockReturnValue(range);
    sensed.set([{ piece: floor.piece('Z') }, { piece: floor.piece('G') }]);
    fixture.detectChanges();
    expect(told()).toEqual([['225px', '10px', '何かの気配']]);
  });
});
