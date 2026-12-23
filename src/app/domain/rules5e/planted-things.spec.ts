import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { rollDeathSave, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { armourOf } from '@axe/domain/rules5e/conditions';
import { gripOf } from '@axe/domain/rules5e/grips';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { glowsOf } from '@axe/domain/rules5e/light-sources';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { worthOfUprooting } from '@axe/domain/rules5e/planted-things';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { isKnownTo } from '@axe/domain/rules5e/sensing';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const ROD = 'rod-of-alertness';
const AURA = `${ROD}:aura`;
const PULL = 'action/deed/pull-out';

describe.each(EDITIONS)('a rod of alertness, by the %s rules', (edition) => {
  function fight() {
    const { spells } = rulesShelf(edition);
    const wizard = withGear(adventurerOf('wizard', 9, edition, { spells, seed: 'rod' }), [ROD], edition);
    const battle: Battle = battleOf(
      [
        ['me', wizard, 5, 5],
        ['friend', dummy(), 8, 5],
        ['foe', dummy(), 6, 7],
      ],
      { edition }
    );
    const [me, friend, foe] = ['me', 'friend', 'foe'].map((id) => fighterIn(battle, id));
    me.grip = [ROD];
    return { battle, me, friend, foe };
  }

  const plant = ({ battle, me }: ReturnType<typeof fight>): void => {
    const [use] = handUsesOf(battle, me).filter(({ key }) => key.includes(AURA));
    doByHand(battle, me, { key: use.key, at: 5 * 20 + 6 }, rolls());
  };

  const saves = (battle: Battle, one: Fighter): number =>
    saveOddsOf(battle, one, 'wis', { name: 'x', by: undefined }).bonus;

  it('has whoever holds it notice more and be quicker, and casts four spells at no cost', () => {
    const { battle, me } = fight();
    const [boon] = me.creature.traits!.flatMap((one) => (one.name === ROD ? [one] : []));
    expect(boon).toMatchObject({ holding: ROD, boon: { readier: true, noticesWell: true } });
    const casts = handUsesOf(battle, me).filter(({ key, isReady }) => isReady && key.endsWith(`/0@${ROD}`));
    expect(casts.map(({ key }) => key.split('/')[2])).toEqual([
      'detect-evil-and-good',
      'detect-magic',
      'detect-poison-and-disease',
      'see-invisibility',
    ]);
  });

  it('guards those of the side of whoever planted it in its bright light, out of their hands till it is pulled out', () => {
    const at = fight();
    const { battle, me, friend, foe } = at;
    const those = [me, friend, foe];
    const before = those.map((one) => [armourOf(one), saves(battle, one)]);
    plant(at);
    const more = those.map((one, nth) => [armourOf(one) - before[nth][0], saves(battle, one) - before[nth][1]]);
    expect(more).toEqual([
      [1, 1],
      [1, 1],
      [0, 0],
    ]);
    expect(rollDeathSave(battle, friend, rolls([10, 20])).roll.total).toBe(11);
    expect(glowsOf(battle).some(({ shed }) => 'bright' in shed && shed.bright === 60)).toBe(true);
    expect(gripOf(battle, me)).toEqual([]);
    expect(handUsesOf(battle, me).some(({ key, isReady }) => isReady && key.endsWith(`@${ROD}`))).toBe(false);
    battle.turn = 'foe';
    expect(handUsesOf(battle, foe).some(({ key, isReady }) => key === PULL && isReady)).toBe(false);
    foe.at = 5 * 20 + 7;
    expect([worthOfUprooting(battle, foe) > 0, worthOfUprooting(battle, me)]).toEqual([true, 0]);
    expect(handUsesOf(battle, foe).some(({ key, isReady }) => key === PULL && isReady)).toBe(true);
    doByHand(battle, foe, { key: PULL }, rolls());
    expect([battle.standing, armourOf(friend), friend.effects]).toEqual([[], before[1][0], []]);
    me.grip = [ROD];
    expect(gripOf(battle, me)).toEqual([ROD]);
  });

  it('tells them where what is invisible is in that light, friends of nobody alone by the older rules', () => {
    const at = fight();
    const { battle, me, friend, foe } = at;
    plant(at);
    expect(isKnownTo(battle, me, foe)).toBe(false);
    for (const one of [friend, foe]) one.effects.push({ name: 'x', from: 'foe', condition: 'invisible' });
    expect([isKnownTo(battle, me, foe), isKnownTo(battle, me, friend)]).toEqual([true, edition !== '5.1']);
    battle.standing[0].cells = [me.at];
    expect(isKnownTo(battle, me, foe)).toBe(false);
  });
});
