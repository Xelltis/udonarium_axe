import { ObjectStore } from '@axe/core/sync/object-store';
import { CHOHAN_TABLE_IDENTIFIER, ChohanTable } from '@axe/domain/chohan/chohan-table';
import { SICBO_TABLE_IDENTIFIER, SicboTable } from '@axe/domain/sicbo/sicbo-table';

describe('MinigameTable', () => {
  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('goes from no round to bets taken to the throw shown, with no throw held before', () => {
    const table = new SicboTable(SICBO_TABLE_IDENTIFIER);
    table.initialize();

    expect([table.currentPhase, table.shownDice]).toEqual(['idle', null]);
    table.open('r1', 'dealer', 1);
    expect([table.currentPhase, table.round, table.dealer, table.dice, table.shownDice]).toEqual([
      'open',
      'r1',
      'dealer',
      '',
      null,
    ]);
    table.show([2, 4, 6], 2);
    expect([table.currentPhase, table.dice, table.shownDice, table.changedAt]).toEqual([
      'shown',
      '2,4,6',
      [2, 4, 6],
      2,
    ]);
  });

  it('calls a round off with no throw, keeping the throws before', () => {
    const table = new ChohanTable(CHOHAN_TABLE_IDENTIFIER);
    table.initialize();
    table.open('r1', 'dealer', 1);
    table.show([1, 2], 2);
    table.open('r2', 'dealer', 3);
    table.sweep(4);

    expect([table.currentPhase, table.shownDice, table.pastThrows]).toEqual(['idle', null, [[1, 2]]]);
  });

  it('reads the throws of its own game alone, as many dice as it throws', () => {
    const table = new SicboTable(SICBO_TABLE_IDENTIFIER);
    table.initialize();
    table.history = '1,2,3;4,5;6,6,6';
    table.phase = 'shown';
    table.dice = '1,2';

    expect([table.pastThrows, table.shownDice]).toEqual([
      [
        [1, 2, 3],
        [6, 6, 6],
      ],
      null,
    ]);
  });
});
