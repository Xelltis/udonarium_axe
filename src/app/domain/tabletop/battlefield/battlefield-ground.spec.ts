import {
  BATTLEFIELD_GROUND_IDS,
  BATTLEFIELD_GROUNDS,
  type BattlefieldGroundId,
  isWalkedGround,
} from '@axe/domain/tabletop/battlefield/battlefield-ground';

function idsWhere(matches: (id: BattlefieldGroundId) => boolean): BattlefieldGroundId[] {
  return BATTLEFIELD_GROUND_IDS.filter(matches);
}

describe('the grounds of a battlefield', () => {
  it('cost one more cell in a wood, on a hill and in shallows, two in the mountains and nine in deep water', () => {
    const costing = (extraCost: number) => idsWhere((id) => BATTLEFIELD_GROUNDS[id].extraCost === extraCost).sort();

    expect(costing(1)).toEqual(['forest', 'hill', 'shallows']);
    expect(costing(2)).toEqual(['mountain']);
    expect(costing(9)).toEqual(['lake', 'river', 'sea']);
  });

  it('let no piece into houses, walls, peaks and what stands in a square', () => {
    expect(idsWhere((id) => BATTLEFIELD_GROUNDS[id].barred).sort()).toEqual(['fixture', 'house', 'peak', 'rampart']);
  });

  it('are walked where they are neither barred nor deep under water', () => {
    expect(idsWhere((id) => !isWalkedGround(id)).sort()).toEqual(
      ['fixture', 'house', 'lake', 'peak', 'rampart', 'river', 'sea'].sort()
    );
  });
});
