import { type Asked, AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isDown, isUnbeaten, winnerOf } from '@axe/domain/rules5e/battle';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { heal, hurt } from '@axe/domain/rules5e/harm';
import { isKnockedOut } from '@axe/domain/rules5e/knocked-out';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { askedBy, handDoes } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const CLUB = dummy().actions![0];
const BOW = { ...CLUB, name: 'Bow', to: 'ranged', reach: undefined, range: [80, 320] } as typeof CLUB;
const DART = { ...CLUB, name: 'Dart', to: 'either', range: [20, 60] } as typeof CLUB;

/** A fight in which one strikes a foe that any blow fells, so many cells off. */
function atFoe(edition: RulesEdition, foe: Partial<Creature> = {}, off = 1): Battle {
  const me = dummy({ hp: 40, actions: [CLUB, BOW, DART] });
  return battleOf(
    [
      ['me', me, 5, 5],
      ['foe', dummy({ hp: 5, ...foe }), 5 + off, 5],
      ['foe2', dummy({ hp: 5 }), 5, 6],
    ],
    { edition }
  );
}

interface Struck {
  battle: Battle;
  foe: Fighter;
  beats: Beat[];
  asked: Asked[];
}

/** Has the blow of a name fell the foe, whoever strikes it answering each thing it is asked of that as told. */
function fell(make: () => Battle, name: string, picks: readonly string[]): Struck {
  const asked: Asked[] = [];
  for (;;) {
    const battle = make();
    const answers = asked.map(({ key }, at) => ({ key, pick: picks[at] ?? PASS }));
    battle.asking = askingWith(({ side }) => side !== 'party', answers);
    try {
      const beats = handDoes(battle, fighterIn(battle, 'me'), name, { targets: ['foe'] }, rolls([19, 20]));
      return { battle, foe: fighterIn(battle, 'foe'), beats, asked };
    } catch (thrown) {
      if (!(thrown instanceof AskedNow)) throw thrown;
      asked.push(thrown.asked);
    }
  }
}

describe.each(EDITIONS)('a blow from near that would kill, %s', (edition) => {
  it('may knock out in place of that, as whoever strikes it is asked', () => {
    const { foe, asked, beats } = fell(() => atFoe(edition), 'Club', ['spares']);
    expect(asked.map(({ who, about }) => [who, about.is, about.at])).toEqual([['me', 'fells', 'foe']]);
    expect(asked[0].options.map(({ id }) => id)).toEqual(['spares', 'none']);
    expect([foe.dead, hasCondition(foe, 'unconscious'), hasCondition(foe, 'prone')]).toEqual([undefined, true, true]);
    expect(beats).toContainEqual({ is: 'knockedOut', who: 'foe', by: 'me', hp: edition === '5.1' ? 0 : 1 });
    expect(beats.map(({ is }) => is)).not.toContain('dead');
  });

  it('kills where that is let by', () => {
    const { foe, asked } = fell(() => atFoe(edition), 'Club', [PASS]);
    expect([foe.dead, asked.length]).toEqual([true, 1]);
  });

  it('kills, and is asked of no more in the fight, where nobody is to be spared', () => {
    const { battle, foe } = fell(() => atFoe(edition), 'Club', ['none']);
    const me = fighterIn(battle, 'me');
    expect([foe.dead, me.unsparing]).toEqual([true, true]);
    me.spent.action = false;
    battle.asking = askingWith(() => false, []);
    handDoes(battle, me, 'Club', { targets: ['foe2'] }, rolls([19, 20]));
    expect(fighterIn(battle, 'foe2').dead).toBe(true);
  });

  it('kills with no question where it is shot or thrown, or nothing makes whom it strikes unconscious', () => {
    expect(fell(() => atFoe(edition), 'Bow', []).asked).toEqual([]);
    expect(fell(() => atFoe(edition, {}, 3), 'Dart', []).asked).toEqual([]);
    expect(fell(() => atFoe(edition), 'Dart', ['spares']).foe.dead).toBeUndefined();
    const { foe, asked } = fell(() => atFoe(edition, { conditionImmune: ['unconscious'] }), 'Club', []);
    expect([foe.dead, asked.length]).toEqual([true, 0]);
  });

  it('is nothing for harm that is no blow of anybody’s', () => {
    const battle = atFoe(edition);
    battle.asking = askingWith(() => false, []);
    const foe = fighterIn(battle, 'foe');
    hurt(battle, foe, [{ type: 'fire', amount: 9 }], { by: 'me', name: 'fire-bolt' }, rolls());
    expect(foe.dead).toBe(true);
  });

  it('kills where whoever strikes is left to itself', () => {
    const battle = atFoe(edition);
    handDoes(battle, fighterIn(battle, 'me'), 'Club', { targets: ['foe'] }, rolls([19, 20]));
    expect(fighterIn(battle, 'foe').dead).toBe(true);
  });

  it('puts whoever is knocked out down for good as far as the fight goes', () => {
    const { battle, foe } = fell(() => atFoe(edition), 'Club', ['spares']);
    fighterIn(battle, 'foe2').dead = true;
    expect([isUnbeaten(foe), winnerOf(battle)]).toEqual([false, 'party']);
  });
});

describe('one knocked out', () => {
  it('is steady with no hit points left by the older rules, and up again with any', () => {
    const { battle, foe } = fell(() => atFoe('5.1'), 'Club', ['spares']);
    expect([foe.hp, foe.steady, isDown(foe)]).toEqual([0, true, true]);
    heal(battle, foe, 3, 'cure-wounds');
    expect([foe.hp, hasCondition(foe, 'unconscious')]).toEqual([3, false]);
  });

  it('has one hit point left by the newer, and comes round with any more', () => {
    const { battle, foe } = fell(() => atFoe('5.2.1'), 'Club', ['spares']);
    expect([foe.hp, isKnockedOut(foe), isDown(foe)]).toEqual([1, true, false]);
    heal(battle, foe, 3, 'cure-wounds');
    expect([foe.hp, isKnockedOut(foe), hasCondition(foe, 'unconscious')]).toEqual([4, false, false]);
  });

  it('dies of the next harm that brings it down, where nobody spares it again', () => {
    const { battle, foe } = fell(() => atFoe('5.2.1'), 'Club', ['spares']);
    hurt(battle, foe, [{ type: 'fire', amount: 4 }], { by: 'me', name: 'fire-bolt' }, rolls());
    expect(foe.dead).toBe(true);
  });
});

describe('whoever is asked of a blow that would kill', () => {
  it('is told whom it fells', () => {
    const battle = atFoe('5.2.1');
    const me = fighterIn(battle, 'me');
    const asked = askedBy(battle, () => handDoes(battle, me, 'Club', { targets: ['foe'] }, rolls([19, 20])));
    expect(asked.about).toEqual({ is: 'fells', who: 'me', at: 'foe', name: 'Club' });
  });
});
