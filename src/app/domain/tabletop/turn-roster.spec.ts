import {
  buildTurnRoster,
  mayHoldTurn,
  mayInterruptTurn,
  TurnPiece,
  TurnStanding,
} from '@axe/domain/tabletop/turn-roster';
import { UNASSIGNED_SIDE } from '@axe/domain/tabletop/turn-side';
import { NO_HOLDING } from '@axe/domain/tabletop/turn-state';

function piece(identifier: string, more: Partial<TurnPiece> = {}): TurnPiece {
  return {
    identifier,
    partyIdentifier: '',
    ridingOn: '',
    rideSeat: '',
    mountable: '',
    noTurn: false,
    hideInventory: false,
    partTurns: '',
    ...more,
  };
}

const ids = (pieces: readonly TurnPiece[]) => pieces.map((one) => one.identifier);

describe('the turn roster', () => {
  it('goes round the pieces in the order given, leaving out those who take no turn or are kept out of view', () => {
    const roster = buildTurnRoster([piece('a'), piece('b', { noTurn: true }), piece('c', { hideInventory: true })], {
      mode: 'initiative',
      sideOrder: [],
    });

    expect(ids(roster.order)).toEqual(['a']);
    expect(roster.sides).toEqual([]);
  });

  it('keeps the parts of a body kept out of view out with it, listing them where the hidden are asked for', () => {
    const pieces = [
      piece('a'),
      piece('boss', { hideInventory: true }),
      piece('head', { ridingOn: 'boss', rideSeat: 'part' }),
      piece('idol', { noTurn: true }),
      piece('arm', { ridingOn: 'idol', rideSeat: 'part' }),
    ];

    expect(ids(buildTurnRoster(pieces, { mode: 'initiative', sideOrder: [] }).order)).toEqual(['a', 'arm']);
    expect(ids(buildTurnRoster(pieces, { mode: 'initiative', sideOrder: [], includeHidden: true }).order)).toContain(
      'head'
    );
  });

  it('lists the pieces kept out of view where it is asked to', () => {
    const roster = buildTurnRoster([piece('a'), piece('c', { hideInventory: true })], {
      mode: 'initiative',
      sideOrder: [],
      includeHidden: true,
    });

    expect(ids(roster.order)).toEqual(['a', 'c']);
  });

  it('has a mount and whoever sits behind take their turn in the turn of the one riding in front', () => {
    const roster = buildTurnRoster(
      [
        piece('horse', { mountable: '1' }),
        piece('knight', { ridingOn: 'horse', rideSeat: 'rider' }),
        piece('squire', { ridingOn: 'horse', rideSeat: 'passenger' }),
        piece('crate', { ridingOn: 'horse', rideSeat: 'cargo' }),
      ],
      { mode: 'initiative', sideOrder: [] }
    );

    expect(ids(roster.order)).toEqual(['knight', 'crate']);
    expect(ids(roster.companions.get('knight') ?? [])).toEqual(['horse', 'squire']);
  });

  it('leaves a mount its own turn where the one in front takes none', () => {
    const roster = buildTurnRoster(
      [piece('horse', { mountable: '1' }), piece('knight', { ridingOn: 'horse', rideSeat: 'rider', noTurn: true })],
      { mode: 'initiative', sideOrder: [] }
    );

    expect(ids(roster.order)).toEqual(['horse']);
    expect(roster.companions.size).toBe(0);
  });

  describe('the parts of a body', () => {
    const dragon = (partTurns: string, more: Partial<TurnPiece> = {}) => [
      piece('knight'),
      piece('dragon', { partTurns, ...more }),
      piece('head', { ridingOn: 'dragon', rideSeat: 'part' }),
      piece('wing', { ridingOn: 'dragon', rideSeat: 'part', noTurn: true }),
      piece('arm', { ridingOn: 'dragon', rideSeat: 'part' }),
    ];

    it('lists the parts that act in their body’s turn right after it, the rest of its companions aboard it', () => {
      const roster = buildTurnRoster(dragon(''), { mode: 'initiative', sideOrder: [], ownPartTurns: true });

      expect(ids(roster.order)).toEqual(['knight', 'dragon']);
      expect(ids(roster.companions.get('dragon') ?? [])).toEqual(['head', 'wing', 'arm']);
      expect(ids(roster.partsAlong.get('dragon') ?? [])).toEqual(['head', 'arm']);
      expect(ids(roster.aboard.get('dragon') ?? [])).toEqual(['wing']);
    });

    it('goes round each part in its own turn, where the body has its parts take their own', () => {
      const roster = buildTurnRoster(dragon('own'), { mode: 'initiative', sideOrder: [], ownPartTurns: true });

      expect(ids(roster.order)).toEqual(['knight', 'dragon', 'head', 'arm']);
      expect(roster.companions.size).toBe(0);
      expect(roster.partsAlong.size).toBe(0);
    });

    it('has the parts act in their body’s turn, as one it does not know has them, where the round does not allow their own', () => {
      const roster = buildTurnRoster(dragon('own'), { mode: 'initiative', sideOrder: [] });

      expect(ids(roster.order)).toEqual(['knight', 'dragon']);
      expect(ids(roster.partsAlong.get('dragon') ?? [])).toEqual(['head', 'arm']);
    });

    it('gathers a part taking its own turn under its own side, side by side', () => {
      const pieces = [
        piece('dragon', { partyIdentifier: 'red', partTurns: 'own' }),
        piece('head', { ridingOn: 'dragon', rideSeat: 'part', partyIdentifier: 'blue' }),
      ];
      const roster = buildTurnRoster(pieces, {
        mode: 'faction',
        sideOrder: ['blue', 'red', UNASSIGNED_SIDE],
        ownPartTurns: true,
      });

      expect(ids(roster.order)).toEqual(['head', 'dragon']);
    });

    it('lists the parts of a mount ridden in front as aboard the one riding it, not along the mount', () => {
      const pieces = [
        piece('wyvern', { mountable: '1' }),
        piece('tail', { ridingOn: 'wyvern', rideSeat: 'part' }),
        piece('rider', { ridingOn: 'wyvern', rideSeat: 'rider' }),
      ];
      const roster = buildTurnRoster(pieces, { mode: 'initiative', sideOrder: [], ownPartTurns: true });

      expect(ids(roster.order)).toEqual(['rider']);
      expect(ids(roster.aboard.get('rider') ?? [])).toEqual(['wyvern', 'tail']);
      expect(roster.partsAlong.size).toBe(0);
    });

    it('keeps a part kept out of the inventory off the list, unless the hidden are asked for', () => {
      const pieces = dragon('').map((one) => (one.identifier === 'arm' ? { ...one, hideInventory: true } : one));

      expect(
        ids(buildTurnRoster(pieces, { mode: 'initiative', sideOrder: [] }).partsAlong.get('dragon') ?? [])
      ).toEqual(['head']);
      expect(
        ids(
          buildTurnRoster(pieces, { mode: 'initiative', sideOrder: [], includeHidden: true }).partsAlong.get(
            'dragon'
          ) ?? []
        )
      ).toEqual(['head', 'arm']);
    });
  });

  it('gathers the pieces under their sides in the order the sides are taken, side by side', () => {
    const roster = buildTurnRoster(
      [piece('a', { partyIdentifier: 'red' }), piece('b'), piece('c', { partyIdentifier: 'blue' })],
      { mode: 'faction', sideOrder: ['blue', 'red', UNASSIGNED_SIDE] }
    );

    expect(roster.sides.map((group) => group.side)).toEqual(['blue', 'red', UNASSIGNED_SIDE]);
    expect(ids(roster.order)).toEqual(['c', 'a', 'b']);
  });
});

describe('waiting to step in', () => {
  const order = ['a', 'b'];
  const acting = (more: Partial<TurnStanding> = {}): TurnStanding => ({
    phase: 'acting',
    acted: [],
    holding: NO_HOLDING,
    ...more,
  });

  it('is open to a piece the round reaches while one is under way', () => {
    expect(mayHoldTurn(acting(), order, 'a')).toBe(true);
    expect(mayHoldTurn(acting({ phase: 'roundStart' }), order, 'a')).toBe(true);
    expect(mayHoldTurn(acting({ phase: 'idle' }), order, 'a')).toBe(false);
    expect(mayHoldTurn(acting({ phase: 'roundEnd' }), order, 'a')).toBe(false);
    expect(mayHoldTurn(acting(), order, 'z')).toBe(false);
  });

  it('is closed to a piece that has had its turn, waits already, or had its turn stepped into', () => {
    expect(mayHoldTurn(acting({ acted: ['a'] }), order, 'a')).toBe(false);
    expect(mayHoldTurn(acting({ holding: { ...NO_HOLDING, held: ['a'] } }), order, 'a')).toBe(false);
    expect(mayHoldTurn(acting({ holding: { ...NO_HOLDING, interrupted: ['a'] } }), order, 'a')).toBe(false);
  });

  it('lets a waiting piece step in while it has not had its turn and the round reaches it', () => {
    const waiting = acting({ holding: { ...NO_HOLDING, held: ['a', 'z'] } });

    expect(mayInterruptTurn(waiting, order, 'a')).toBe(true);
    expect(mayInterruptTurn(waiting, order, 'b')).toBe(false);
    expect(mayInterruptTurn(waiting, order, 'z')).toBe(false);
    expect(mayInterruptTurn({ ...waiting, acted: ['a'] }, order, 'a')).toBe(false);
    expect(mayInterruptTurn({ ...waiting, phase: 'roundEnd' }, order, 'a')).toBe(false);
  });
});
