import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { castAhead } from '@axe/domain/rules5e/blows';
import { clearAfterFight, restLong, restShort } from '@axe/domain/rules5e/resting';
import type { EffectEnd, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn, passTurn, passTurns, wearOff } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { under } from '@axe/testing/rules5e-met';

/** Two of a party and two foes, who act in the order a, foe, b, foe2. */
function four(): Battle {
  const battle = battleOf([
    ['a', dummy(), 5, 5],
    ['foe', dummy(), 8, 5],
    ['b', dummy(), 5, 7],
    ['foe2', dummy(), 8, 7],
  ]);
  battle.turn = 'a';
  return battle;
}

function lay(battle: Battle, on: string, ...effects: Partial<EffectOn>[]): Fighter {
  const fighter = fighterIn(battle, on);
  fighter.effects.push(...effects.map((one) => ({ name: 'x', from: 'foe', ...one })));
  return fighter;
}

/** Takes a foe out of a fight for good, and its piece off the board with it. */
function fell(battle: Battle, id: string): void {
  battle.order = battle.fighters.map((one) => one.id);
  battle.fighters = battle.fighters.filter((one) => one.id !== id);
}

const names = ({ effects }: Fighter): string[] => effects.map(({ name }) => name);

describe('what somebody who has died brought', () => {
  it('runs out by the turns that one would have had, whether it lies on the board yet or not', () => {
    for (const isOff of [true, false]) {
      const battle = four();
      const a = lay(battle, 'a', { condition: 'poisoned', turns: 2 }, { until: 'sourceEnd', condition: 'blinded' });
      if (isOff) fell(battle, 'foe');
      else fighterIn(battle, 'foe').dead = true;
      passTurns(battle, 'a', 'b', rolls());
      expect(under(a)).toEqual(['poisoned']);
      passTurns(battle, 'b', 'a', rolls());
      expect(a.effects[0].turns).toBe(1);
      passTurns(battle, 'a', 'b', rolls());
      expect(under(a)).toEqual([]);
    }
  });

  it('ends at the start of the turn it would have had, and not before', () => {
    const battle = four();
    const [a, b] = [lay(battle, 'a', { until: 'sourceStart' }), lay(battle, 'b', { until: 'sourceStart' })];
    fell(battle, 'foe');
    passTurns(battle, 'b', 'a', rolls());
    beginTurn(battle, a, rolls());
    endTurn(battle, a, rolls());
    expect([names(a), names(b)]).toEqual([['x'], ['x']]);
    passTurns(battle, 'a', 'b', rolls());
    expect([names(a), names(b)]).toEqual([[], []]);
  });

  it('is saved against as the turn it would have had begins, where it holds a save over till then', () => {
    const battle = four();
    const hold = { save: 'con' as const, dc: 10, at: 'sourceStart' as const, fails: {} };
    const a = lay(battle, 'a', { hold, condition: 'restrained' });
    fell(battle, 'foe');
    expect(passTurn(battle, 'foe', rolls([15, 20])).map(({ is }) => is)).toEqual(['save', 'condition']);
    expect(under(a)).toEqual([]);
  });

  it('goes by the turns of those alone who take none any more', () => {
    const battle = four();
    const a = lay(battle, 'a', { turns: 5 }, { from: 'foe2', turns: 5 });
    passTurns(battle, 'a', 'a', rolls());
    expect(a.effects.map(({ turns }) => turns)).toEqual([5, 5]);
    fighterIn(battle, 'foe2').dead = true;
    passTurns(battle, 'a', 'a', rolls());
    expect(a.effects.map(({ turns }) => turns)).toEqual([5, 4]);
  });

  it('lets no turns go by before the first of a fight, nor after one that is no part of it', () => {
    const battle = four();
    const a = lay(battle, 'a', { turns: 5 });
    fell(battle, 'foe');
    passTurns(battle, '', 'a', rolls());
    passTurns(battle, 'a', 'nobody', rolls());
    expect(a.effects[0].turns).toBe(5);
  });

  it('ends what one who died in its own turn left standing as that turn ends', () => {
    const battle = four();
    battle.standing.push({ spell: 'grease', from: 'foe', cells: [1], turns: 1 } as Battle['standing'][number]);
    fell(battle, 'foe');
    wearOff(battle, 'foe', rolls());
    expect(battle.standing).toEqual([]);
  });
});

describe('what lies on somebody from a fight before', () => {
  it('counts by the turns of the one it lies on, in a fight whoever brought it is no part of', () => {
    const battle = four();
    const a = lay(battle, 'a', { from: 'dead before', turns: 2, condition: 'poisoned' });
    const b = lay(battle, 'b', { from: 'dead before', until: 'sourceStart' });
    endTurn(battle, a, rolls());
    endTurn(battle, b, rolls());
    expect(a.effects[0].turns).toBe(1);
    beginTurn(battle, b, rolls());
    expect(names(b)).toEqual([]);
    endTurn(battle, a, rolls());
    expect(under(a)).toEqual([]);
  });
});

describe('what a fight leaves on a party', () => {
  const left = (one: Partial<EffectOn>): boolean => {
    const battle = four();
    const a = lay(battle, 'a', one);
    clearAfterFight([a, fighterIn(battle, 'b')]);
    return a.effects.length > 0;
  };
  const until = (end: EffectEnd): boolean => left({ until: end });

  it('is what has time left', () => {
    expect(left({ turns: 3, condition: 'poisoned' })).toBe(true);
    expect(left({ turns: 3, boon: { ac: 1 } })).toBe(true);
    expect(left({ condition: 'prone' })).toBe(false);
    expect(left({ condition: 'grappled', escape: 12 })).toBe(false);
  });

  it('is what lasts till it is cured, or till a rest, and nothing that a turn ends', () => {
    expect([until('cured'), until('shortRest'), until('longRest')]).toEqual([true, true, true]);
    const turnBound = (['sourceStart', 'sourceEnd', 'targetStart', 'targetEnd', 'leaves'] as const).map(until);
    expect(turnBound).toEqual([false, false, false, false, false]);
  });

  it('is exhaustion, what binds one to a spell, what shapes it, and what took some off a score', () => {
    expect(left({ condition: 'exhaustion' })).toBe(true);
    expect([left({ binds: true }), left({ shapes: true }), left({ lowers: { str: 1 } })]).toEqual([true, true, true]);
  });

  it('is being sent off to another plane for good, and not being kept out of the fight for a while', () => {
    const gone = (one: Partial<EffectOn>): (boolean | undefined)[] => {
      const battle = four();
      const a = lay(battle, 'a', { name: 'gone', ...one });
      a.gone = true;
      clearAfterFight([a]);
      return [a.gone, a.effects.length > 0];
    };
    expect(gone({})).toEqual([true, true]);
    const ways: Partial<EffectOn>[] = [
      { turns: 9 },
      { until: 'targetStart' },
      { held: true },
      { riding: true },
      { wayOut: { name: 'maze', ability: 'int', dc: 20 } },
    ];
    expect(ways.map(gone)).toEqual(ways.map(() => [undefined, false]));
  });

  it('is not what keeps one up off the ground, or goes on only while it fights', () => {
    expect(left({ holdsUp: true, turns: 9 })).toBe(false);
    expect(left({ boon: { rage: { kept: 'attackOrHurt', endsUnder: 'unconscious' } }, turns: 9 })).toBe(false);
  });

  it('is with it what lies on one under it alone, and not what lies on one under what is over', () => {
    const battle = four();
    const a = lay(
      battle,
      'a',
      { condition: 'poisoned', turns: 9 },
      { condition: 'unconscious', while: 'poisoned' },
      { name: 'y', condition: 'grappled' },
      { name: 'y', condition: 'restrained', while: 'grappled' }
    );
    clearAfterFight([a]);
    expect(under(a)).toEqual(['poisoned', 'unconscious']);
  });

  it('has a barbarian leave off raging with the fight, but for one whose rage persists', () => {
    const raging = (level: number, edition: '5.1' | '5.2.1'): string[] => {
      const battle = battleOf([['a', adventurerOf('barbarian', level, edition), 5, 5]], { edition });
      const a = fighterIn(battle, 'a');
      const rage = usesOf(battle, a, 'bonus').find(({ action }) => action.name === 'Rage');
      perform(battle, a, rage!, {}, rolls());
      expect(names(a)).toEqual(['Rage']);
      clearAfterFight([a]);
      return names(a);
    };
    for (const edition of ['5.1', '5.2.1'] as const) {
      expect(raging(14, edition)).toEqual([]);
      expect(raging(15, edition)).toEqual(['Rage']);
    }
  });

  it('keeps one concentrating on a spell for as long as it lies on any of them, whoever is seen to first', () => {
    const battle = four();
    const [a, b] = [fighterIn(battle, 'a'), fighterIn(battle, 'b')];
    a.holding = 'bless';
    lay(battle, 'b', { name: 'bless', from: 'a', held: true, turns: 2, boon: { rolls: '+1d4' } });
    clearAfterFight([a, b]);
    expect(a.holding).toBe('bless');
    expect(wearBetweenFights(battle, 1, rolls())).toEqual([]);
    expect([a.holding, b.effects[0].turns]).toEqual(['bless', 1]);
    expect(wearBetweenFights(battle, 1, rolls())).toEqual([{ is: 'boon', who: 'b', name: 'bless', on: false }]);
    expect(a.holding).toBeUndefined();

    a.holding = 'hold-person';
    lay(battle, 'b', { name: 'hold-person', from: 'a', held: true, condition: 'grappled' });
    clearAfterFight([a, b]);
    expect(a.holding).toBeUndefined();
  });

  it('gives the hit points back that it had more of as its time is up between fights', () => {
    const battle = four();
    const a = lay(battle, 'a', { name: 'aid', boon: { hp: 5 }, turns: 10 });
    Object.assign(a, { hp: 25, maxHp: 25 });
    clearAfterFight([a]);
    expect([a.hp, a.maxHp]).toEqual([25, 25]);
    wearBetweenFights(battle, 10, rolls());
    expect([a.hp, a.maxHp]).toEqual([20, 20]);
  });

  it('leaves time alone that runs on till something else ends it', () => {
    const battle = four();
    const a = lay(battle, 'a', { until: 'cured', condition: 'petrified' });
    wearBetweenFights(battle, 100000, rolls());
    expect(under(a)).toEqual(['petrified']);
  });
});

describe('a rest', () => {
  it('ends what lasts till one, and leaves what has time left or lasts till it is cured', () => {
    const battle = four();
    const all = [{ until: 'shortRest' }, { until: 'longRest' }, { until: 'cured' }, { turns: 5 }] as const;
    const a = lay(battle, 'a', ...all);
    restShort(a, rolls());
    expect(a.effects.map(({ until, turns }) => until ?? turns)).toEqual(['longRest', 'cured', 5]);
    restLong(a, '5.2.1');
    expect(a.effects.map(({ until, turns }) => until ?? turns)).toEqual(['cured', 5]);
  });
});

describe('a spell cast before a fight', () => {
  it('is not cast again while it lies on one yet', () => {
    const casting: SpellsAction = {
      kind: 'spells',
      name: 'Spellcasting',
      text: '',
      ability: 'int',
      dc: 15,
      bonus: 7,
      spells: [{ spell: 'mage-armor', slot: 1, ahead: true }],
      slots: { '1': 2 },
    };
    const battle = battleOf([['a', dummy({ actions: [casting] }), 5, 5]]);
    const a = fighterIn(battle, 'a');
    castAhead(battle, a, rolls());
    clearAfterFight([a]);
    expect(castAhead(battle, a, rolls())).toEqual([]);
    expect([a.used['slot:1'], names(a)]).toEqual([1, ['mage-armor']]);
    wearBetweenFights(battle, 4800, rolls());
    castAhead(battle, a, rolls());
    expect([a.used['slot:1'], names(a)]).toEqual([2, ['mage-armor']]);
  });
});
