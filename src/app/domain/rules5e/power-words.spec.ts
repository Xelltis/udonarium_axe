import type { Beat } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { takeStep } from '@axe/domain/rules5e/choose';
import { conditionsOf, speedOf } from '@axe/domain/rules5e/conditions';
import { bring } from '@axe/domain/rules5e/harm';
import { STANDS_UP } from '@axe/domain/rules5e/power-words';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

/** A mage who knows one word of power, and a foe with so many hit points beside it. */
function facing(edition: RulesEdition, word: string, hp: number, foe: Partial<Creature> = {}) {
  const battle = battleOf(
    [
      ['mage', casterOf({ [word]: 9 }), 4, 5],
      ['foe', dummy({ hp, ...foe }), 5, 5],
    ],
    { edition }
  );
  const [mage, one] = battle.fighters;
  return { battle, mage, foe: one };
}

/** Has the mage speak its word at somebody. */
function speak({ battle, mage }: ReturnType<typeof facing>, word: string, at = 'foe', draw = rolls()): Beat[] {
  const use = usesOf(battle, mage, 'action').find(({ cast }) => cast?.spell.id === word)!;
  return perform(battle, mage, use, { targets: [at] }, draw);
}

describe('a word of power that kills', () => {
  it('kills one with a hundred hit points in either edition', () => {
    const dead = EDITIONS.map((edition) => {
      const at = facing(edition, 'power-word-kill', 100);
      speak(at, 'power-word-kill');
      return at.foe.dead;
    });
    expect(dead).toEqual([true, true]);
  });

  it('does nothing to one with more by the older rules, and hurts it by the newer', () => {
    const left = EDITIONS.map((edition) => {
      const at = facing(edition, 'power-word-kill', 101);
      speak(at, 'power-word-kill', 'foe', rolls([3, 12], [4, 12], [5, 12]));
      return at.foe.hp;
    });
    expect(left).toEqual([101, 101 - 12 - 9 * 7]);
  });

  it('goes by the hit points of the shape one is in', () => {
    const at = facing('5.1', 'power-word-kill', 300);
    at.foe.form = { id: 'wolf', hp: 20, maxHp: 20 };
    speak(at, 'power-word-kill');
    expect(at.foe.dead).toBe(true);
  });

  it('is spoken at one it kills before one it only hurts', () => {
    const { battle } = facing('5.2.1', 'power-word-kill', 101);
    const mage = fighterIn(battle, 'mage');
    battle.fighters.push({ ...structuredClone(fighterIn(battle, 'foe')), id: 'foe-2', hp: 100, at: mage.at + 20 });
    takeStep(battle, mage, rolls());
    expect(battle.fighters.map(({ dead }) => !!dead)).toEqual([false, false, true]);
    const older = facing('5.1', 'power-word-kill', 101);
    expect(takeStep(older.battle, older.mage, rolls())).not.toContainEqual(
      expect.objectContaining({ name: 'power-word-kill' })
    );
  });
});

describe('a word of power that stuns', () => {
  /** Has the turn of the mage end, and the one of the foe begin and end with a save that comes up so. */
  function turnOf(at: ReturnType<typeof facing>, draw: Draw): void {
    endTurn(at.battle, at.mage, draw);
    beginTurn(at.battle, at.foe, draw);
    endTurn(at.battle, at.foe, draw);
    beginTurn(at.battle, at.mage, draw);
  }

  it('lasts till the save against it is made, however long that takes', () => {
    for (const edition of EDITIONS) {
      const at = facing(edition, 'power-word-stun', 150);
      speak(at, 'power-word-stun');
      for (let round = 0; round < 15; round++) turnOf(at, rolls([1, 20]));
      expect(conditionsOf(at.foe)).toContain('stunned');
      turnOf(at, rolls([20, 20]));
      expect(conditionsOf(at.foe)).not.toContain('stunned');
    }
  });

  it('does nothing to one with more hit points by the older rules, and by the newer stops it for a round', () => {
    const at = EDITIONS.map((edition) => facing(edition, 'power-word-stun', 151));
    for (const each of at) speak(each, 'power-word-stun');
    expect(at.map(({ battle, foe }) => [conditionsOf(foe), speedOf(battle, foe)])).toEqual([
      [[], 30],
      [[], 0],
    ]);
    turnOf(at[1], rolls());
    expect(speedOf(at[1].battle, at[1].foe)).toBe(30);
  });

  it('is saved against so many rounds alone as lie on one, with no fight on, each told that ends it', () => {
    const kept = (rounds: number, turns: number, ...faces: number[]) => {
      const { battle, foe } = facing('5.2.1', 'power-word-stun', 150);
      foe.effects.push({ name: 'x', from: 'mage', condition: 'paralyzed', turns, save: { ability: 'con', dc: 15 } });
      foe.effects.push({ name: 'y', from: 'mage', condition: 'stunned', save: { ability: 'con', dc: 15 } });
      const beats = wearBetweenFights(battle, rounds, rolls(...faces.map((face) => [face, 20] as const)));
      const saves = beats.flatMap((beat) => (beat.is === 'save' ? [`${beat.name} ${beat.made}`] : []));
      return { saves, left: conditionsOf(foe) };
    };
    expect(kept(3, 10, 1, 1, 20, 1, 1)).toEqual({ saves: ['x true', 'y false', 'y false'], left: ['stunned'] });
    expect(kept(3, 1, 1, 1, 1, 20)).toEqual({ saves: ['y true'], left: [] });
    expect(kept(1, 10, 1, 1)).toEqual({ saves: ['x false', 'y false'], left: ['paralyzed', 'stunned'] });
  });

  it('is told as shaken off with no fight on though something else has one under the same condition still', () => {
    const { battle, foe } = facing('5.2.1', 'power-word-stun', 150);
    for (const name of ['x', 'y']) {
      foe.effects.push({ name, from: 'mage', condition: 'stunned', save: { ability: 'con', dc: 15 } });
    }
    const beats = wearBetweenFights(battle, 2, rolls([20, 20], [1, 20], [1, 20]));
    const saves = beats.flatMap((beat) => (beat.is === 'save' ? [`${beat.name} ${beat.made}`] : []));
    expect([saves, foe.effects.map(({ name }) => name)]).toEqual([['x true', 'y false', 'y false'], ['y']]);
  });

  it('is not shaken off with no fight on by one who is out cold, who ends no turn', () => {
    const { battle, foe } = facing('5.2.1', 'power-word-stun', 150);
    const save = { ability: 'con', dc: 15 } as const;
    foe.effects.push({ name: 'x', from: 'nobody', condition: 'frightened', endsUnseen: true, save });
    foe.hp = 0;
    wearBetweenFights(battle, 1, rolls([20, 20]));
    expect(foe.effects.map(({ name }) => name)).toContain('x');
  });

  it('is saved against round after round with no fight on', () => {
    for (const [rounds, draw, left] of [
      [2, rolls([1, 20], [1, 20], [20, 20]), true],
      [3, rolls([1, 20], [1, 20], [20, 20]), false],
    ] as const) {
      const at = facing('5.2.1', 'power-word-stun', 150);
      speak(at, 'power-word-stun');
      wearBetweenFights(at.battle, rounds, draw);
      expect(conditionsOf(at.foe).includes('stunned')).toBe(left);
    }
  });
});

describe('a word of power that heals', () => {
  /** A mage who heals a friend that is lying there, stunned and with but a few hit points left. */
  function healed(picks: readonly string[] = [], isSpent = false, until?: 'spell') {
    return askedThrough(
      () => {
        const battle = battleOf(
          [
            ['mage', casterOf({ 'power-word-heal': 9 }), 4, 5],
            ['one', dummy({ hp: 90 }), 5, 5],
          ],
          { edition: '5.2.1' }
        );
        const one = fighterIn(battle, 'one');
        Object.assign(one, { hp: 3, ...(isSpent ? { reacted: true } : {}) });
        for (const is of ['stunned', 'prone'] as const) {
          bring(battle, one, { is, ...(until && is === 'prone' ? { until } : {}) }, { name: 'x', by: 'mage' });
        }
        return battle;
      },
      (battle, draw) => {
        const mage = fighterIn(battle, 'mage');
        const use = usesOf(battle, mage, 'action').find(({ cast }) => cast?.spell.id === 'power-word-heal')!;
        return perform(battle, mage, use, { targets: ['one'] }, draw);
      },
      rolls(),
      picks
    );
  }

  it('gives one all its hit points, ends its being stunned, and lets it get up by its reaction', () => {
    const { battle, asked } = healed([STANDS_UP]);
    const one = fighterIn(battle, 'one');
    expect([one.hp, conditionsOf(one), one.reacted]).toEqual([90, [], true]);
    expect(asked.map(({ who, about }) => [who, about.is, about.name])).toEqual([['one', 'raised', 'power-word-heal']]);
  });

  it('gets nobody up whom something keeps lying there', () => {
    const { battle, asked } = healed([STANDS_UP], false, 'spell');
    expect([conditionsOf(fighterIn(battle, 'one')), asked]).toEqual([['prone'], []]);
  });

  it('leaves one lying that likes to, or that has no reaction left', () => {
    const lying = healed();
    expect(conditionsOf(fighterIn(lying.battle, 'one'))).toEqual(['prone']);
    expect(fighterIn(lying.battle, 'one').reacted).toBeFalsy();
    const spent = healed([STANDS_UP], true);
    expect([conditionsOf(fighterIn(spent.battle, 'one')), spent.asked]).toEqual([['prone'], []]);
  });
});
