import { TestBed } from '@angular/core/testing';
import { PlacingService, PlacingThing } from '@axe/application/tabletop/placing.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PlacingService', () => {
  let placing: PlacingService;
  let landingAt: ReturnType<typeof vi.fn>;

  function thing(id: string) {
    return { id, icon: 'casino', name: id, make: vi.fn<PlacingThing['make']>() };
  }

  beforeEach(() => {
    landingAt = vi.fn((pageX: number, pageY: number) => ({ x: pageX * 2, y: pageY * 2, z: 5 }));
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: TablePickService, useValue: { landingAt } }],
    });
    placing = TestBed.inject(PlacingService);
  });

  it('makes a thing dropped on the table at the point of the table under where it was dropped', () => {
    const die = thing('dice-1');

    placing.place(die, 300, 200);

    expect(landingAt).toHaveBeenCalledWith(300, 200);
    expect(die.make).toHaveBeenCalledWith({ x: 600, y: 400, z: 5 });
    expect(placing.armed()).toBeNull();
  });

  it('holds a thing ready, puts it down under the next press and lets go of it', () => {
    const note = thing('note');
    placing.arm(note, 'keyboard');
    expect(placing.armed()).toBe(note);
    expect(placing.armedBy()).toBe('keyboard');

    placing.putDown(10, 20);

    expect(note.make).toHaveBeenCalledWith({ x: 20, y: 40, z: 5 });
    expect(placing.armed()).toBeNull();
  });

  it('keeps hold of a thing that is put down again and again, until it is told to let go', () => {
    const wall = { ...thing('wall'), staysHeld: true };
    placing.arm(wall);
    placing.putDown(10, 20);
    placing.putDown(30, 20);
    expect(wall.make).toHaveBeenCalledTimes(2);
    expect(placing.armed()).toBe(wall);

    placing.disarm();
    expect(placing.armed()).toBeNull();
  });

  it('holds one thing at a time, the one taken up last', () => {
    const note = thing('note');
    const coin = thing('coin');
    placing.arm(note);
    placing.arm(coin);

    placing.putDown(1, 1);

    expect(note.make).not.toHaveBeenCalled();
    expect(coin.make).toHaveBeenCalledOnce();
  });

  it('lets go of a thing taken up a second time, and of one it is told to let go of', () => {
    const note = thing('note');
    placing.arm(note);
    placing.arm(note);
    expect(placing.armed()).toBeNull();

    placing.arm(note);
    placing.disarm();
    placing.putDown(1, 1);

    expect(note.make).not.toHaveBeenCalled();
  });

  it('makes a thing the table finds the place of at once, letting go of whatever was held', () => {
    const note = thing('note');
    const board = { ...thing('board'), standsByItself: 'behind' as const };
    placing.arm(note);

    placing.arm(board);

    expect(board.make).toHaveBeenCalledOnce();
    expect(note.make).not.toHaveBeenCalled();
    expect(placing.armed()).toBeNull();
  });

  it('puts nothing down while nothing is held', () => {
    placing.putDown(1, 1);

    expect(landingAt).not.toHaveBeenCalled();
  });

  it('counts each time the list is asked for in a sheet', () => {
    placing.askForSheet();
    placing.askForSheet();

    expect(placing.sheetRequests()).toBe(2);
  });
});
