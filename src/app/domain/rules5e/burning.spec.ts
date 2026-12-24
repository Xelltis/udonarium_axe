import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { hasCondition } from '@axe/domain/rules5e/battle';
import { BURNING, isAflame } from '@axe/domain/rules5e/burning';
import { tendingOf } from '@axe/domain/rules5e/festering';
import { doByHand } from '@axe/domain/rules5e/hand';
import type { Festering, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;

/** The fire a magmin leaves on whom it touches, as the rules have it. */
function fireOf(edition: RulesEdition): Festering {
  const touch = rulesShelf(edition)
    .monster('magmin')
    .actions?.find(({ name }) => name === 'Touch');
  const hit = touch?.kind === 'attack' ? touch.hit : undefined;
  if (!hit?.festers) throw new Error('a magmin sets nobody on fire');
  return hit.festers;
}

/** One on fire, with a friend beside it, where the water is so deep. */
function ablaze(edition: RulesEdition, deep = 0): { battle: Battle; me: Fighter; pal: Fighter } {
  const battle = battleOf(
    [
      ['me', dummy({ hp: 40 }), 5, 5],
      ['pal', dummy({ hp: 40 }), 6, 5],
      ['foe', dummy({ hp: 40 }), 12, 5],
    ],
    { edition }
  );
  const me = fighterIn(battle, 'me');
  battle.ground = { ...battle.ground, waters: new Map([[me.at, deep]]) };
  me.effects.push({ name: 'Touch', from: 'foe', festers: structuredClone(fireOf(edition)) });
  return { battle, me, pal: fighterIn(battle, 'pal') };
}

describe.each(EDITIONS)('somebody on fire, %s', (edition) => {
  it('is put out by going under water altogether, and by no water shallower than it is high', () => {
    const sunk = ablaze(edition, 5);
    settleStanding(sunk.battle, rolls());
    expect(sunk.me.effects.some(isAflame)).toBe(false);
    const wading = ablaze(edition, 4);
    settleStanding(wading.battle, rolls());
    expect(wading.me.effects.some(isAflame)).toBe(true);
  });

  it('burns on over the water', () => {
    const { battle, me } = ablaze(edition, 5);
    me.up = 10;
    me.effects.push({ name: 'fly', from: 'me', holdsUp: true });
    settleStanding(battle, rolls());
    expect(me.effects.some(isAflame)).toBe(true);
  });

  it('is put out by an action, a friend’s by the older rules alone', () => {
    const { battle, me, pal } = ablaze(edition);
    expect(tendingOf(battle, pal, me) !== undefined).toBe(edition === '5.1');
    battle.turn = 'me';
    expect(doByHand(battle, me, { key: 'action/plain/tend', targets: ['me'] }, rolls())).not.toBeNull();
    expect([me.effects.some(isAflame), me.spent.action, hasCondition(me, 'prone')]).toEqual([
      false,
      true,
      edition === '5.2.1',
    ]);
  });
});

it('deals somebody on fire a d4 as each of its turns begins, 5.2.1', () => {
  const { battle, me } = ablaze('5.2.1');
  expect(dealtTo(beginTurn(battle, me, rolls([3, 4])), 'me')).toEqual({ fire: 3 });
  expect(dealtTo(beginTurn(battle, me, rolls([2, 4])), 'me')).toEqual({ fire: 2 });
  expect(fireOf('5.2.1')).toEqual(BURNING);
});
