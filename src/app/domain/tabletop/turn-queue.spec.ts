import { roundHold, roundInterrupt, type TurnSnapshot, type TurnTable } from '@axe/domain/tabletop/turn-machine';
import { comingTurns, type LineReader, turnLineOf } from '@axe/domain/tabletop/turn-queue';
import { NO_HOLDING } from '@axe/domain/tabletop/turn-state';

const UP: TurnSnapshot = {
  round: 2,
  phase: 'acting',
  currentIdentifier: 'b',
  currentSide: '',
  acted: ['a'],
  holding: NO_HOLDING,
  turnStart: '',
};

function table(more: Partial<TurnTable> = {}): TurnTable {
  return {
    mode: 'initiative',
    factionPhaseMode: 'initiative',
    order: ['a', 'b', 'c', 'd'],
    sides: [],
    companionsOf: () => [],
    sideOf: () => null,
    now: 0,
    ...more,
  };
}

const told = (state: TurnSnapshot, on = table()) =>
  comingTurns(state, on).map(({ identifier, round }) => `${identifier}${round}`);

describe('the turns to come', () => {
  it('begins at whose turn it is and puts those who have had theirs in the next round', () => {
    expect(told(UP)).toEqual(['b2', 'c2', 'd2', 'a3']);
    expect(told({ ...UP, currentIdentifier: 'd', acted: ['a', 'b', 'c'] })).toEqual(['d2', 'a3', 'b3', 'c3']);
  });

  it('has nobody come twice where somebody late in the round has had their turn already', () => {
    expect(told({ ...UP, acted: ['d'] })).toEqual(['b2', 'a2', 'c2', 'd3']);
  });

  it('has nobody up as a round opens and closes, and nothing before the first', () => {
    expect(told({ ...UP, phase: 'roundStart', currentIdentifier: '', acted: [] })).toEqual(['a2', 'b2', 'c2', 'd2']);
    expect(told({ ...UP, phase: 'roundEnd', currentIdentifier: '', acted: ['a', 'b', 'c', 'd'] })).toEqual([
      'a3',
      'b3',
      'c3',
      'd3',
    ]);
    expect(told({ ...UP, phase: 'idle', round: 0, currentIdentifier: '', acted: [] })).toEqual([]);
  });

  it('puts whoever waits to step in after those who do not, and whoever was stepped in front of next', () => {
    const held = roundHold(UP, table(), 'b')!.state;
    expect(told(held)).toEqual(['c2', 'd2', 'b2', 'a3']);
    expect(told(roundInterrupt(held, table(), 'b')!.state)).toEqual(['b2', 'c2', 'd2', 'a3']);
  });

  it('goes side by side where the round does, whether or not a side moves freely', () => {
    const sides = [
      { side: 'foes', members: ['c', 'd'] },
      { side: 'heroes', members: ['a', 'b'] },
    ];
    const on = (factionPhaseMode: TurnTable['factionPhaseMode']) =>
      table({
        mode: 'faction',
        factionPhaseMode,
        order: ['c', 'd', 'a', 'b'],
        sides,
        sideOf: (one) => (one < 'c' ? 'heroes' : 'foes'),
      });
    const state = { ...UP, currentIdentifier: 'd', currentSide: 'foes', acted: [] };
    for (const mode of ['free', 'initiative'] as const) expect(told(state, on(mode))).toEqual(['d2', 'c2', 'a2', 'b2']);
    expect(told({ ...state, currentIdentifier: '', acted: ['c', 'd'] }, on('free'))).toEqual(['a2', 'b2', 'c3', 'd3']);
  });

  it('counts whoever was given a turn the round does not go round, and everybody once', () => {
    expect(told({ ...UP, currentIdentifier: 'x' })).toEqual(['x2', 'b2', 'c2', 'd2', 'a3']);
    expect(told(UP, table({ order: [] }))).toEqual(['b2']);
  });
});

describe('the turns to come as a reader is shown them', () => {
  const line = (more: Partial<LineReader> = {}, state = UP) =>
    turnLineOf(comingTurns(state, table()), {
      current: state.currentIdentifier,
      round: state.round,
      isListed: () => true,
      ...more,
    }).map((entry) => {
      if (entry.kind === 'round') return `|${entry.round}`;
      if (entry.kind === 'side') return `[${entry.side}]`;
      return `${entry.isUnseen ? '?' : entry.identifier}${entry.isNow ? '*' : entry.isNext ? '>' : ''}`;
    });

  it('parts those of the next round from those still to move, and tells who is up and who is next', () => {
    expect(line()).toEqual(['b*', 'c>', 'd', '|3', 'a']);
    expect(line({}, { ...UP, currentIdentifier: 'd', acted: ['a', 'b', 'c'] })).toEqual(['d*', '|3', 'a>', 'b', 'c']);
    expect(line({}, { ...UP, phase: 'roundStart', currentIdentifier: '', acted: [] })).toEqual(['a>', 'b', 'c', 'd']);
  });

  it('leaves out whoever is unseen, and tells nothing of them but that somebody takes a turn', () => {
    expect(line({ isListed: (one) => one !== 'c' })).toEqual(['b*', 'd', '|3', 'a']);
    expect(line({ isListed: (one) => one !== 'b' })).toEqual(['?*', 'c>', 'd', '|3', 'a']);
    expect(line({ isListed: (one) => one !== 'a' })).toEqual(['b*', 'c>', 'd']);
  });

  it('parts the sides where the round goes by them, again in the next round, and tells no side of the unseen', () => {
    const sideOf = (one: string) => (one < 'c' ? 'heroes' : 'foes');
    expect(line({ sideOf })).toEqual(['[heroes]', 'b*', '[foes]', 'c>', 'd', '|3', '[heroes]', 'a']);
    expect(line({ sideOf, isListed: (one) => one !== 'b' })).toEqual([
      '?*',
      '[foes]',
      'c>',
      'd',
      '|3',
      '[heroes]',
      'a',
    ]);
    expect(line({ sideOf, isListed: (one) => one < 'c' })).toEqual(['[heroes]', 'b*', '|3', '[heroes]', 'a']);
  });

  it('is nothing for nobody', () => {
    expect(turnLineOf([], { current: '', round: 1, isListed: () => true })).toEqual([]);
  });
});
