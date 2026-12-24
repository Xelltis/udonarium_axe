import { grant } from '@axe/domain/rules5e/harm';
import { loreOf } from '@axe/domain/rules5e/hunters-lore';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { type Faced, facing, heroOf } from '@axe/testing/rules5e-adventurers';
import { rolls } from '@axe/testing/rules5e-fights';

/** A ranger of a level facing a foe, which is under its mark. */
function marking(foe: Partial<Creature> = {}, level = 3, by = 'me'): Faced {
  const faced = facing(heroOf('ranger', level), '5.2.1', foe);
  const boon = { marked: [{ dice: '1d6', type: 'force' as const }] };
  grant(faced.battle, faced.foe, boon, { name: 'hunters-mark', by }, rolls());
  return faced;
}

describe('what a ranger knows of whoever is under its mark', () => {
  it('is all it is immune to, resists and takes worst', () => {
    const { battle, me } = marking({
      immune: ['poison'],
      conditionImmune: ['poisoned', 'charmed'],
      resists: ['cold', 'nonmagical'],
      withstands: ['slashing'],
      vulnerable: ['fire'],
    });
    expect(loreOf(battle, me)).toEqual({
      who: 'foe',
      immune: ['poison'],
      proof: ['poisoned', 'charmed'],
      resists: ['cold', 'nonmagical'],
      withstands: ['slashing'],
      vulnerable: ['fire'],
    });
  });

  it('counts in what is laid on it', () => {
    const { battle, me, foe } = marking({ resists: ['cold'] });
    const boon = { resists: ['fire' as const], proofAgainst: ['frightened' as const] };
    grant(battle, foe, boon, { name: 'ward', by: 'foe' }, rolls());
    expect(loreOf(battle, me)).toMatchObject({ resists: ['cold', 'fire'], proof: ['frightened'] });
  });

  it('is nothing before level 3, with nobody under its mark, or of one under the mark of another', () => {
    const [early, other] = [marking({}, 2), marking({}, 3, 'friend')];
    const none = facing(heroOf('ranger', 3));
    expect([early, other, none].map(({ battle, me }) => loreOf(battle, me))).toEqual([null, null, null]);
  });
});
