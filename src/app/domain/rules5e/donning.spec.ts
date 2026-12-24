import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { armourOf } from '@axe/domain/rules5e/conditions';
import { dismiss, dismissable } from '@axe/domain/rules5e/dismissing';
import { settleShields } from '@axe/domain/rules5e/donning';
import type { ClothesOver } from '@axe/domain/rules5e/gear-armour';
import { hasShieldUp, weaponsOwned } from '@axe/domain/rules5e/grips';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { handsLeft } from '@axe/domain/rules5e/hands';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { worthOfOwnGift } from '@axe/domain/rules5e/own-gifts';
import type { Creature, RulesEdition, SmallAction } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const SHIELD = 'animated-shield';
const CALL = `bonus/deed/${SHIELD}`;
const DON = 'action/plain/don';

describe.each(EDITIONS)('a shield that hovers about whoever it guards, by the %s rules', (edition) => {
  const made = (role: AdventurerRole, clothes: ClothesOver, worn: string[]): Creature => {
    const { spells } = rulesShelf(edition);
    return withGear(adventurerOf(role, 5, edition, { spells, seed: 'aloft', clothes }), worn, edition);
  };

  function fight(role: AdventurerRole = 'fighter', worn: string[] = [SHIELD]): { battle: Battle; me: Fighter } {
    const clothes: ClothesOver = { armour: 'chain-mail', shield: true };
    const battle: Battle = battleOf(
      [
        ['me', made(role, clothes, worn), 5, 5],
        ['foe', dummy({ hp: 100 }), 6, 5],
      ],
      { edition }
    );
    battle.redress = (_, over) => made(role, { ...clothes, ...over }, worn);
    return { battle, me: fighterIn(battle, 'me') };
  }

  const call = ({ battle, me }: ReturnType<typeof fight>): void => {
    doByHand(battle, me, { key: CALL }, rolls());
    me.spent.bonus = false;
  };

  it('guards as any other does, and leaves the hand that held it as it is called', () => {
    const at = fight();
    const { battle, me } = at;
    const plain = made('fighter', { armour: 'chain-mail', shield: false }, []);
    me.grip = [];
    expect([armourOf(me) - plain.ac, handsLeft(battle, me)]).toEqual([2, 1]);
    call(at);
    expect([armourOf(me) - plain.ac, handsLeft(battle, me), hasShieldUp(me)]).toEqual([2, 2, false]);
    expect(settleShields(battle)).toEqual([]);
    expect(dismissable(battle, me)).toEqual([{ spell: SHIELD, takes: 'bonus' }]);
    dismiss(battle, me, SHIELD, rolls());
    expect(settleShields(battle)).toEqual([]);
    expect([handsLeft(battle, me), hasShieldUp(me), me.unworn]).toEqual([1, true, undefined]);
  });

  it('falls to the floor where no hand is free for it as it is over, and is put on again with an action', () => {
    const at = fight();
    const { battle, me } = at;
    call(at);
    const [sword, other] = weaponsOwned(battle, me);
    me.grip = [sword, other];
    const guarded = armourOf(me);
    me.effects = [];
    const beats: Beat[] = settleShields(battle);
    expect(beats).toEqual([{ is: 'sheds', who: 'me', what: 'shield' }]);
    expect([guarded - armourOf(me), me.unworn, me.creature.gear]).toEqual([2, ['shield'], undefined]);
    me.grip = [sword];
    expect(handUsesOf(battle, me).some(({ key, isReady }) => key === DON && isReady)).toBe(true);
    doByHand(battle, me, { key: DON }, rolls());
    expect([armourOf(me), me.unworn, me.creature.gear]).toEqual([guarded, undefined, [SHIELD]]);
  });

  it('is over as whoever it guards can act no more, and stays on their arm where they have the hand for it', () => {
    const at = fight();
    const { battle, me } = at;
    call(at);
    me.effects.push({ name: 'Sleep', from: 'foe', condition: 'incapacitated' });
    settleShields(battle);
    expect([me.effects.some(({ boon }) => boon?.shieldAloft), hasShieldUp(me), me.unworn]).toEqual([
      false,
      true,
      undefined,
    ]);
  });

  it('is called by one left to itself for what it strikes harder with in both hands, and for nothing else', () => {
    const deed = (creature: Creature): SmallAction =>
      creature.bonus!.find((one): one is SmallAction => one.kind === 'gives' && one.name === SHIELD)!;
    const worth = (weapons: string[]): number => {
      const { battle, me } = fight('fighter');
      const { actions = [] } = me.creature;
      me.creature = {
        ...me.creature,
        actions: actions.filter((one) => one.kind === 'attack' && weapons.includes(one.name)),
      };
      return worthOfOwnGift(battle, me, deed(me.creature)) ?? NaN;
    };
    expect(worth(['Longsword'])).toBe(0);
  });
});

describe('the blow of the other hand beside a shield that hovers, by the 5.1 rules', () => {
  it('is there for as long as the shield is up by itself', () => {
    const { spells } = rulesShelf('5.1');
    const pack = { weapons: [{ of: 'shortsword' as const, count: 2 }], shield: true as const };
    const creature = withGear(adventurerOf('fighter', 5, '5.1', { spells, pack }), [SHIELD], '5.1');
    const battle = battleOf(
      [
        ['me', creature, 5, 5],
        ['foe', dummy({ hp: 100 }), 6, 5],
      ],
      { edition: '5.1' }
    );
    const me = fighterIn(battle, 'me');
    const strikes = (): boolean => {
      me.spent.bonus = false;
      return handUsesOf(battle, me).some(({ key, isReady }) => isReady && /^bonus\/blow\/.*Shortsword/.test(key));
    };
    doByHand(battle, me, { key: 'action/blow/Shortsword', targets: ['foe'] }, rolls([10, 20]));
    expect(strikes()).toBe(false);
    doByHand(battle, me, { key: CALL }, rolls());
    expect(strikes()).toBe(true);
  });
});
