import { ChohanTable } from '@axe/domain/chohan/chohan-table';

describe('ChohanTable', () => {
  let table: ChohanTable;

  beforeEach(() => {
    table = new ChohanTable('chohan-spec');
    table.initialize();
  });

  afterEach(() => table.destroy());

  it('starts with no round open and nothing thrown', () => {
    expect(table.currentPhase).toBe('idle');
    expect(table.shownDice).toBeNull();
    expect(table.pastThrows).toEqual([]);
  });

  it('opens a round under the seat that put the cup down, holding no throw', () => {
    table.open('r1', 'peer-a', 100);

    expect(table.currentPhase).toBe('open');
    expect(table.round).toBe('r1');
    expect(table.dealer).toBe('peer-a');
    expect(table.dice).toBe('');
    expect(table.changedAt).toBe(100);
  });

  it('shows the throw and remembers it first', () => {
    table.open('r1', 'peer-a', 100);
    table.show([4, 6], 200);
    table.open('r2', 'peer-b', 300);
    table.show([2, 3], 400);

    expect(table.currentPhase).toBe('shown');
    expect(table.shownDice).toEqual([2, 3]);
    expect(table.pastThrows).toEqual([
      [2, 3],
      [4, 6],
    ]);
  });

  it('forgets the throw shown once the next cup goes down', () => {
    table.open('r1', 'peer-a', 100);
    table.show([4, 6], 200);

    table.open('r2', 'peer-a', 300);

    expect(table.shownDice).toBeNull();
    expect(table.dice).toBe('');
  });

  it('calls a round off with no throw and remembers none', () => {
    table.open('r1', 'peer-a', 100);

    table.sweep(200);

    expect(table.currentPhase).toBe('idle');
    expect(table.pastThrows).toEqual([]);
    expect(table.changedAt).toBe(200);
  });

  it('reads an unknown phase as no round open', () => {
    table.phase = 'later';

    expect(table.currentPhase).toBe('idle');
  });
});
