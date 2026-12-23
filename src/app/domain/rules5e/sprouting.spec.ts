import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { die } from '@axe/domain/rules5e/harm';
import { sproutOver } from '@axe/domain/rules5e/sprouting';
import { battleOf, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const DAY = 24 * 600;

/** A limb cut off a troll, about on its own. */
function limb(): Battle {
  const { monster } = rulesShelf('5.2.1');
  return battleOf([['foe', monster('troll-limb')!, 4, 4]], { edition: '5.2.1', ground: openGround(20, 20) });
}

const toldOf = (beats: readonly Beat[]): Beat['is'][] =>
  beats.map(({ is }) => is).filter((is) => ['sprouts', 'vanish', 'summon'].includes(is));

describe('a limb cut off a troll', () => {
  it('turns into a troll after a day on the highest face of its die', () => {
    const battle = limb();
    expect(toldOf(wearBetweenFights(battle, DAY - 1, rolls()))).toEqual([]);
    const beats = wearBetweenFights(battle, 1, rolls([12, 12]));
    expect(toldOf(beats)).toEqual(['sprouts', 'vanish', 'summon']);
    expect(beats).toContainEqual({ is: 'sprouts', who: 'foe', name: 'Troll Spawn', die: 12, face: 12, into: 'troll' });
    const [old, grown] = battle.fighters;
    expect([old.dead, grown.creature.id, grown.side, grown.at, grown.called]).toEqual([
      true,
      'troll',
      'foes',
      old.at,
      { id: 'troll' },
    ]);
  });

  it('withers away on any other', () => {
    const battle = limb();
    const beats = wearBetweenFights(battle, DAY, rolls([11, 12]));
    expect(toldOf(beats)).toEqual(['sprouts', 'vanish']);
    expect([battle.fighters.length, battle.fighters[0].dead]).toEqual([1, true]);
    expect(toldOf(wearBetweenFights(battle, DAY, rolls()))).toEqual([]);
  });

  it('comes to nothing once it is destroyed, nor while it is off the plane', () => {
    const battle = limb();
    die(battle, fighterIn(battle, 'foe'), rolls());
    expect(toldOf(wearBetweenFights(battle, DAY, rolls()))).toEqual([]);
    expect(sproutOver(battle, fighterIn(battle, 'foe'), DAY, rolls())).toEqual([]);
    const away = limb();
    fighterIn(away, 'foe').gone = true;
    expect(sproutOver(away, fighterIn(away, 'foe'), DAY, rolls())).toEqual([]);
  });
});
