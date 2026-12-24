import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { blowNamed } from '@axe/domain/rules5e/gear-kit';
import { gripOf, heldThingsOf, isInHand, waysReady } from '@axe/domain/rules5e/grips';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { blowOfStaff } from '@axe/domain/rules5e/weapons';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

const holder = (staff: string, edition: RulesEdition, role: AdventurerRole = 'wizard'): Creature => {
  const { spells } = rulesShelf(edition);
  return withGear(adventurerOf(role, 9, edition, { spells, seed: 'staffs' }), [staff], edition);
};

function fight(staff: string, edition: RulesEdition, foe: Partial<Creature> = {}) {
  const battle: Battle = battleOf(
    [
      ['me', holder(staff, edition), 5, 5],
      ['foe', dummy({ hp: 200, ac: 5, ...foe }), 6, 5],
    ],
    { edition }
  );
  const [me, other] = ['me', 'foe'].map((id) => fighterIn(battle, id));
  me.grip = [];
  return { battle, me, foe: other };
}

const lostBy = ({ maxHp, hp }: Fighter): number => maxHp - hp;

describe.each(EDITIONS)('a staff that does more than strike, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';

  it('is a quarterstaff as well, the better for its magic where the book has it so', () => {
    const blowWith = (staff: string, as = staff) => blowNamed(holder(as, edition), blowOfStaff(staff));
    const plain = blowWith('staff-of-power', 'staff-of-power:plain')!;
    const betterBy = (staff: string) => blowWith(staff) && blowWith(staff)!.bonus - plain.bonus;
    expect(['staff-of-power', 'staff-of-the-magi', 'staff-of-thunder-and-lightning'].map(betterBy)).toEqual([2, 2, 2]);
    expect([betterBy('staff-of-charming'), blowWith('staff-of-charming')?.magical === true]).toEqual([0, isOlder]);
    expect([betterBy('staff-of-fire'), blowWith('staff-of-fire')?.magical]).toEqual([
      isOlder ? undefined : 0,
      undefined,
    ]);
    expect(betterBy('wand-of-web')).toBeUndefined();
  });

  it('is one thing in its hands, whether it casts by it or strikes with it', () => {
    const { battle, me, foe } = fight('staff-of-power', edition);
    const blow = blowOfStaff('staff-of-power');
    expect(heldThingsOf(me)).toEqual([blow]);
    expect(waysReady(battle, me).filter((way) => way.length === 1 && way[0] === blow)).toHaveLength(1);
    const cast = handUsesOf(battle, me).find(({ key }) => /magic-missile.*staff-of-power/.test(key))!;
    doByHand(battle, me, { key: cast.key, targets: ['foe'] }, () => 0.5);
    expect([gripOf(battle, me), isInHand(me, 'staff-of-power')]).toEqual([[blow], true]);
    me.spent.action = false;
    const before = lostBy(foe);
    doByHand(battle, me, { key: `action/blow/${blow}`, targets: ['foe'] }, rolls([15, 20], [4, 6]));
    expect(lostBy(foe) - before).toBeGreaterThan(5);
    me.grip = ['staff-of-power'];
    expect(gripOf(battle, me)).toEqual([blow]);
  });

  it('is but a plain quarterstaff to one it is not attuned to, where it is one to anybody', () => {
    const blowWith = (staff: string) => blowNamed(holder(`${staff}:plain`, edition), blowOfStaff(staff));
    expect([blowWith('staff-of-power')?.magical, blowWith('staff-of-power') !== undefined]).toEqual([undefined, true]);
    expect(blowWith('staff-of-frost') === undefined).toBe(isOlder);
  });
});
