import { TestBed } from '@angular/core/testing';
import { FloorCanvasesService } from '@axe/application/tabletop/floor-canvases.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { aimTaken$ } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { AimMarksService } from '@axe/features/dungeon-run/aim-marks.service';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AimMarksService', () => {
  let store: ObjectStore;
  let floor: LittleFloor;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    floor = littleFloor(['a....G', '......', '.....H']);
    TestBed.inject(AimMarksService);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const laid = () => {
    TestBed.tick();
    return TestBed.inject(FloorCanvasesService)
      .all()
      .filter(({ id }) => id.startsWith('aims'));
  };
  const idOf = (letter: string) => floor.piece(letter).identifier;

  it('lays an arrow from the one who aims to each of the others, for as long as the aim lasts', () => {
    aimTaken$.emit({ by: idOf('a'), at: [idOf('G'), idOf('H')], ms: 500 });
    const [marks] = laid();
    expect(marks.box.x).toBeLessThan(26);
    expect(marks.box.x + marks.box.width).toBeGreaterThan(300);
    expect(marks.box.height).toBeGreaterThan(100);
    vi.advanceTimersByTime(499);
    expect(laid()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(laid()).toEqual([]);
  });

  it('leaves out either end the reader is not to know of, and those who are gone', () => {
    const listed = vi.spyOn(TestBed.inject(VisionService), 'mayBeListed');
    listed.mockImplementation((piece) => piece !== floor.piece('H'));
    aimTaken$.emit({ by: idOf('a'), at: [idOf('H'), 'nobody'], ms: 500 });
    aimTaken$.emit({ by: idOf('H'), at: [idOf('a')], ms: 500 });
    aimTaken$.emit({ by: 'nobody', at: [idOf('a')], ms: 500 });
    expect(laid()).toEqual([]);
  });

  it('lays the ring at the feet of the one aimed at, however high the other stands', () => {
    floor.piece('a').posZ = 100;
    aimTaken$.emit({ by: idOf('a'), at: [idOf('G')], ms: 500 });
    const ring = laid()[0];
    expect([ring.heightPx, ring.box.width < 90]).toEqual([5, true]);
    expect(laid().map(({ heightPx }) => heightPx)).toEqual([5, 105]);
  });

  it('marks one right beside with a ring alone, there being no room for an arrow', () => {
    floor.piece('G').location = { name: 'table', x: 50, y: 0 };
    aimTaken$.emit({ by: idOf('a'), at: [idOf('G')], ms: 500 });
    const [marks] = laid();
    expect(marks.box.x).toBeGreaterThan(30);
    expect(marks.box.width).toBeLessThan(90);
  });
});
