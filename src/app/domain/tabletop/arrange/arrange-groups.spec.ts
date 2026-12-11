import { arrangeGroupsOf, GroupedPiece } from '@axe/domain/tabletop/arrange/arrange-groups';

interface Named extends GroupedPiece {
  readonly name: string;
}

const piece = (name: string, partyIdentifier = '', isNpc = false): Named => ({ name, partyIdentifier, isNpc });
const reversed = (pieces: readonly Named[]) => [...pieces].reverse();
const names = (groups: Named[][]) => groups.map((group) => group.map((one) => one.name));

describe('arrangeGroupsOf', () => {
  it('puts each party first in the order given, its members as the room holds them', () => {
    const pieces = [piece('a1', 'a'), piece('b1', 'b'), piece('a2', 'a'), piece('b2', 'b')];

    expect(names(arrangeGroupsOf(pieces, ['b', 'a'], reversed))).toEqual([
      ['b1', 'b2'],
      ['a1', 'a2'],
    ]);
  });

  it('puts the player characters in no party next, then the rest, each in the order they stand', () => {
    const pieces = [piece('npc1', '', true), piece('pc1'), piece('member', 'a'), piece('pc2'), piece('npc2', '', true)];

    expect(names(arrangeGroupsOf(pieces, ['a'], reversed))).toEqual([['member'], ['pc2', 'pc1'], ['npc2', 'npc1']]);
  });

  it('counts a piece of a party no longer there as in none, and makes no group nobody is in', () => {
    const pieces = [piece('lost', 'gone'), piece('npc', '', true)];

    expect(names(arrangeGroupsOf(pieces, ['a', '', 'a'], (loose) => [...loose]))).toEqual([['lost'], ['npc']]);
  });
});
