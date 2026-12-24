import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { doByHand } from '@axe/domain/rules5e/hand';
import { cutDeep, growBack, partsLost, regrow } from '@axe/domain/rules5e/lopping';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const BLADE = { name: 'Sharp Sword', by: 'foe' };
const TWO_MINUTES = 20;

function tended(edition: RulesEdition) {
  const battle = battleOf(
    [
      ['me', casterOf({ regenerate: 7 }, { hp: 200 }), 5, 5],
      ['hurt', dummy({ hp: 200 }), 6, 5],
      ['far', dummy({ hp: 200 }), 12, 5],
    ],
    { edition }
  );
  battle.leisure = true;
  const [me, hurt, far] = ['me', 'hurt', 'far'].map((id) => fighterIn(battle, id));
  return { battle, me, hurt, far };
}

function lop(battle: Battle, who: Fighter): void {
  cutDeep(battle, who, { lops: true }, BLADE, rolls([20, 20]));
}

/** The ways regenerate is offered with no fight on, and casting it one of them. */
const waysOf = (battle: Battle, me: Fighter) =>
  asideUsesOf(battle, me)
    .filter(({ name }) => name === 'regenerate')
    .map(({ way }) => way);
function heals(battle: Battle, me: Fighter, way?: string): void {
  me.spent = freshTurn();
  const { key } = asideUsesOf(battle, me).find((one) => one.name === 'regenerate' && one.way === way)!;
  expect(doAside(battle, me, { key, targets: ['hurt'] }, rolls())).not.toBeNull();
}

describe('a blade that cuts limbs off', () => {
  it('takes one where another 20 comes up, and one more after it', () => {
    const { battle, hurt } = tended('5.1');
    expect(cutDeep(battle, hurt, { lops: true }, BLADE, rolls([19, 20]))).toEqual([]);
    expect(partsLost(hurt)).toBe(0);
    const beats = cutDeep(battle, hurt, { lops: true }, BLADE, rolls([20, 20]));
    expect(beats).toContainEqual({ is: 'limbLost', who: 'hurt', count: 1 });
    lop(battle, hurt);
    expect([partsLost(hurt), hurt.effects.length]).toEqual([2, 1]);
  });

  it('wearies whoever it hits by the newer rules, with no die for it', () => {
    const { battle, hurt } = tended('5.2.1');
    cutDeep(battle, hurt, { wearies: true }, BLADE, rolls([1, 20]));
    expect([exhaustionOf(hurt), partsLost(hurt)]).toEqual([1, 0]);
  });

  it('does nothing more to the dead, and nothing where it cuts nothing off', () => {
    const { battle, hurt } = tended('5.1');
    expect(cutDeep(battle, hurt, {}, BLADE, rolls([20, 20]))).toEqual([]);
    hurt.dead = true;
    expect(cutDeep(battle, hurt, { lops: true }, BLADE, rolls([20, 20]))).toEqual([]);
    expect(partsLost(hurt)).toBe(0);
  });

  it.each([
    ['5.1', 20, 1, 0],
    ['5.1', 19, 0, 0],
    ['5.2.1', 20, 0, 1],
    ['5.2.1', 19, 0, 0],
  ] as const)('does so as a sword of sharpness strikes by %s with a %i', (edition, face, lost, wearied) => {
    const armed = withGear(adventurerOf('fighter', 3, edition), ['sword-of-sharpness/Longsword'], edition);
    const battle = battleOf(
      [
        ['me', armed, 5, 5],
        ['foe', dummy({ hp: 200, ac: 1 }), 6, 5],
      ],
      { edition }
    );
    const foe = fighterIn(battle, 'foe');
    let isFirst = true;
    const draw = () => {
      const drawn = isFirst ? (face - 0.5) / 20 : 0.99;
      isFirst = false;
      return drawn;
    };
    doByHand(
      battle,
      fighterIn(battle, 'me'),
      { key: 'action/blow/sword-of-sharpness Longsword', targets: ['foe'] },
      draw
    );
    expect(foe.hp).toBeLessThan(200);
    expect([partsLost(foe), exhaustionOf(foe)]).toEqual([lost, wearied]);
  });
});

describe('what is cut off', () => {
  it('grows again as the body is made whole, told of where there was any', () => {
    const { battle, hurt } = tended('5.1');
    expect(growBack(hurt)).toEqual([]);
    lop(battle, hurt);
    expect(growBack(hurt)).toEqual([{ is: 'limbsGrown', who: 'hurt', count: 1 }]);
    expect(hurt.effects).toEqual([]);
  });

  it('grows with nothing on somebody to make it', () => {
    const { battle, hurt } = tended('5.1');
    lop(battle, hurt);
    expect(regrow(hurt, 1000)).toEqual([]);
    expect(partsLost(hurt)).toBe(1);
  });
});

describe.each(EDITIONS)('regenerate by %s', (edition) => {
  const plain = edition === '5.1' ? 'regrow' : undefined;

  it('has the severed parts grow again after two minutes, a turn at a time', () => {
    const { battle, me, hurt } = tended(edition);
    lop(battle, hurt);
    heals(battle, me, plain);
    for (let turn = 1; turn < TWO_MINUTES; turn++) beginTurn(battle, hurt, rolls());
    expect(partsLost(hurt)).toBe(1);
    beginTurn(battle, hurt, rolls());
    expect(partsLost(hurt)).toBe(0);
  });

  it('has them grow again between fights too, and what is lost later while it lasts', () => {
    const { battle, me, hurt } = tended(edition);
    lop(battle, hurt);
    heals(battle, me, plain);
    wearBetweenFights(battle, TWO_MINUTES - 1, rolls());
    expect(partsLost(hurt)).toBe(1);
    wearBetweenFights(battle, 1, rolls());
    expect(partsLost(hurt)).toBe(0);
    lop(battle, hurt);
    beginTurn(battle, hurt, rolls());
    expect(partsLost(hurt)).toBe(0);
  });

  it('knits a part held to the stump at once by the older rules alone, beside somebody who has lost one', () => {
    const { battle, me, hurt, far } = tended(edition);
    expect(waysOf(battle, me)).toEqual([plain]);
    lop(battle, far);
    expect(waysOf(battle, me)).toEqual([plain]);
    lop(battle, hurt);
    expect(waysOf(battle, me)).toEqual(edition === '5.1' ? ['regrow', 'knit'] : [undefined]);
    if (edition !== '5.1') return;
    heals(battle, me, 'knit');
    expect(partsLost(hurt)).toBe(0);
  });
});
