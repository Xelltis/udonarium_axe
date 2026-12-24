import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { bestReshaping, isTurnedBy, worthOfLeavingShape } from '@axe/domain/rules5e/shape-worth';
import { formFor, worthOfShape } from '@axe/domain/rules5e/shapes';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;

/** Has somebody cast a spell with its action, in the way named where it has any. */
function cast(battle: Battle, who: string, spell: string, targets: string[], way?: string): Beat[] {
  const one = up(battle, who);
  const use = usesOf(battle, one, 'action').find(
    ({ cast: is, standing }) => is?.spell.id === spell && !standing && (way === undefined || is.way === way)
  )!;
  return perform(battle, one, use, { targets }, rolls([1, 20]));
}

function up(battle: Battle, who: string): Fighter {
  const one = fighterIn(battle, who);
  battle.turn = who;
  one.spent = freshTurn();
  return one;
}

const [CLUB] = dummy().actions as AttackAction[];
/** A dummy whose blows tell, with many hit points. */
const brute = (over: Partial<Creature> = {}): Creature =>
  dummy({
    hp: 90,
    cr: 5,
    actions: [{ ...CLUB, name: 'Maul', bonus: 9, hit: { damage: [{ dice: '20d6+9', type: 'bludgeoning' }] } }],
    ...over,
  });

describe('a foe one of a side has turned into something else', () => {
  const fight = (edition: RulesEdition): Battle => {
    const battle = battleOf(
      [
        ['a', casterOf({ polymorph: 4 }), 2, 2],
        ['b', dummy(), 5, 5],
        ['foe', brute(), 6, 5],
        ['foe2', dummy(), 8, 5],
      ],
      { edition }
    );
    cast(battle, 'a', 'polymorph', ['foe']);
    return battle;
  };

  it.each(EDITIONS)('is left alone by it for as long as there is another to go for, by %s', (edition) => {
    const battle = fight(edition);
    expect(fighterIn(battle, 'foe').form).toBeDefined();
    const b = up(battle, 'b');
    const beats: Beat[] = [];
    for (let step = takeStep(battle, b, rolls()); step && beats.length < 40; step = takeStep(battle, b, rolls())) {
      beats.push(...step);
    }
    const struck = beats.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []));
    expect(struck).toEqual(['foe2']);
  });

  it.each(EDITIONS)('is gone for once it is the last there is, by %s', (edition) => {
    const battle = fight(edition);
    fighterIn(battle, 'foe2').dead = true;
    const b = up(battle, 'b');
    const beats = takeStep(battle, b, rolls()) ?? [];
    expect(beats.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []))).toEqual(['foe']);
  });
});

describe('what one of a foe’s own side has turned it into', () => {
  it.each(EDITIONS)('is nothing to leave it alone for, by %s', (edition) => {
    const battle = battleOf(
      [
        ['b', dummy(), 2, 2],
        ['foe', casterOf({ polymorph: 4 }), 12, 5],
        ['foe2', dummy(), 8, 5],
      ],
      { edition }
    );
    const [b, foe2] = ['b', 'foe2'].map((id) => fighterIn(battle, id));
    expect(isTurnedBy(battle, b, foe2)).toBe(false);
    cast(battle, 'foe', 'polymorph', ['foe2']);
    expect(foe2.form).toBeDefined();
    expect(isTurnedBy(battle, b, foe2)).toBe(false);
    expect(isTurnedBy(battle, fighterIn(battle, 'foe'), foe2)).toBe(true);
  });
});

describe('turning those one keeps in a shape into others', () => {
  const pack = (edition: RulesEdition): Battle => {
    const battle = battleOf(
      [
        ['a', casterOf({ 'animal-shapes': 8 }, { cr: 17 }), 2, 2],
        ['b', dummy(), 5, 2],
        ['c', dummy(), 5, 5],
        ['foe', dummy(), 14, 5],
      ],
      { edition }
    );
    cast(battle, 'a', 'animal-shapes', ['b', 'c'], undefined);
    return battle;
  };
  const again = (battle: Battle) => {
    const a = up(battle, 'a');
    const use = usesOf(battle, a, 'action').find(({ standing }) => standing?.spell === 'animal-shapes')!;
    return { a, use, looked: bestAim(battle, a, use, temperOf(a)) };
  };

  it('is worth it for those with few of the hit points of the last one left, by the older rules', () => {
    const battle = pack('5.1');
    expect(again(battle).looked).toMatchObject({ worth: 0 });
    fighterIn(battle, 'b').form!.hp = 1;
    const { a, use, looked } = again(battle);
    expect(looked.worth).toBeGreaterThan(0);
    expect(looked.aim.targets).toEqual(['b']);
    const before = fighterIn(battle, 'b').form!.id;
    perform(battle, a, use, looked.aim, rolls());
    const { form } = fighterIn(battle, 'b');
    expect(form!.id).not.toBe(before);
    expect(form!.hp).toBe(rulesShelf('5.1').monster(form!.id).hp);
    expect(fighterIn(battle, 'c').form!.id).toBe(before);
  });

  it('is worth nothing by the newer, which give no more of them', () => {
    const battle = pack('5.2.1');
    fighterIn(battle, 'b').tempHp = 0;
    expect(again(battle).looked.worth).toBe(0);
  });
});

describe('turning oneself into another shape', () => {
  it('is worth nothing by the older rules, which give no more hit points for it', () => {
    const battle = battleOf(
      [
        ['a', casterOf({ shapechange: 9 }, { cr: 17 }), 2, 2],
        ['foe', dummy(), 14, 5],
      ],
      { edition: '5.1' }
    );
    cast(battle, 'a', 'shapechange', []);
    const a = up(battle, 'a');
    a.form!.hp = 1;
    const use = usesOf(battle, a, 'action').find(({ standing }) => standing?.spell === 'shapechange')!;
    expect(bestReshaping(battle, a, use)).toEqual({ worth: 0, targets: [] });
  });
});

describe('leaving the shape an animal shapes spell keeps one in', () => {
  const inShape = (creature: Creature): Battle => {
    const battle = battleOf(
      [
        ['a', casterOf({ 'animal-shapes': 8 }), 2, 2],
        ['b', creature, 5, 2],
        ['foe', dummy(), 14, 5],
      ],
      { edition: '5.2.1' }
    );
    cast(battle, 'a', 'animal-shapes', ['b']);
    return battle;
  };
  const worthOf = (battle: Battle): number => {
    const b = up(battle, 'b');
    const use = usesOf(battle, b, 'bonus').find(({ action }) => action.name === 'regain-form')!;
    return bestAim(battle, b, use, temperOf(b)).worth;
  };

  it('is worth it to one that strikes harder as itself, once the hit points it brought are gone', () => {
    const battle = inShape(brute());
    expect(fighterIn(battle, 'b').tempHp).toBeGreaterThan(0);
    expect(worthOf(battle)).toBe(0);
    fighterIn(battle, 'b').tempHp = 0;
    expect(worthOf(battle)).toBeGreaterThan(0);
    fighterIn(battle, 'foe').dead = true;
    expect(worthOf(battle)).toBe(0);
  });

  it('is worth nothing where it is something else that is ended', () => {
    const battle = inShape(brute());
    const b = fighterIn(battle, 'b');
    b.tempHp = 0;
    const ends = (name: string) =>
      worthOfLeavingShape(b, { kind: 'ends', name: 'regain-form', text: '', ends: [name] });
    expect(ends('animal-shapes')).toBeGreaterThan(0);
    expect(ends('bless')).toBe(0);
  });

  it('is worth nothing to one that strikes harder in the shape', () => {
    const battle = inShape(dummy());
    fighterIn(battle, 'b').tempHp = 0;
    expect(worthOf(battle)).toBe(0);
  });
});

describe('what a shape is worth to whoever casts it', () => {
  it.each(EDITIONS)('is less for a friend that deals less a round in it, by %s', (edition) => {
    const worthTo = (creature: Creature): number => {
      const battle = battleOf(
        [
          ['a', casterOf({ polymorph: 4 }), 2, 2],
          ['b', creature, 5, 5],
        ],
        { edition }
      );
      const a = up(battle, 'a');
      const { cast: is } = usesOf(battle, a, 'action').find((use) => use.cast?.spell.id === 'polymorph')!;
      return worthOfShape(battle, a, is!, fighterIn(battle, 'b'));
    };
    const weak = worthTo(dummy({ cr: 5, hp: 400 }));
    expect(weak).toBeGreaterThan(0);
    expect(worthTo(brute({ hp: 400 }))).toBeLessThan(weak);
  });

  it.each(EDITIONS)(
    'is turned into the weakest there is where it is a foe and into the strongest where it is none, by %s',
    (edition) => {
      const { monster } = rulesShelf(edition);
      const into = (who: string): number => {
        const battle = battleOf(
          [
            ['a', casterOf({ 'true-polymorph': 9 }), 2, 2],
            ['b', dummy({ cr: 5 }), 5, 5],
            ['foe', dummy({ cr: 5 }), 9, 9],
          ],
          { edition }
        );
        cast(battle, 'a', 'true-polymorph', [who], 'into-creature');
        return monster(fighterIn(battle, who).form!.id).cr;
      };
      expect([into('foe'), into('b')]).toEqual([0, 5]);
    }
  );

  it.each(EDITIONS)('is that of one which gets about where it is to be, a shark in water alone, by %s', (edition) => {
    const { monster } = rulesShelf(edition);
    const battle = battleOf(
      [
        ['a', casterOf({ polymorph: 4 }), 2, 2],
        ['b', dummy({ cr: 5 }), 5, 5],
        ['foe', dummy({ cr: 5 }), 9, 9],
      ],
      { edition }
    );
    const a = up(battle, 'a');
    const { shape } = battle.spellOf('polymorph')!;
    const whole = ['b', 'foe'].map((who) => formFor(battle, a, shape!, fighterIn(battle, who))!);
    for (const { id } of whole) {
      const { speed } = monster(id);
      expect(!speed.swim || (speed.walk ?? 0) > 5, id).toBe(true);
    }
    const shark = () => formFor(battle, a, { ...shape!, only: ['giant-shark'] }, fighterIn(battle, 'b'))?.id;
    expect(shark()).toBeUndefined();
    const crocodile = formFor(battle, a, { ...shape!, only: ['giant-crocodile'] }, fighterIn(battle, 'b'));
    expect(crocodile?.id).toBe('giant-crocodile');
    const { ground } = battle;
    battle.ground = { ...ground, waters: new Map([...ground.cells.keys()].map((cell) => [cell, 20])) };
    expect(shark()).toBe('giant-shark');
  });

  it.each(EDITIONS)('is more against a foe where that becomes a thing, the hardest there is, by %s', (edition) => {
    const battle = battleOf(
      [
        ['a', casterOf({ 'true-polymorph': 9 }), 2, 2],
        ['foe', brute({ cr: 0 }), 5, 5],
      ],
      { edition }
    );
    const a = up(battle, 'a');
    const foe = fighterIn(battle, 'foe');
    const ways = usesOf(battle, a, 'action').filter((use) => use.cast?.spell.id === 'true-polymorph');
    const by = (way: string) => ways.find((use) => use.cast!.way === way)!.cast!;
    expect(formFor(battle, a, by('into-thing').spell.shape!, foe)?.id).toBe('thing-medium-adamantine');
    const [creature, thing] = ['into-creature', 'into-thing'].map((way) => worthOfShape(battle, a, by(way), foe));
    expect(thing).toBeGreaterThan(creature);
    expect(worthOfShape(battle, a, by('into-thing'), a)).toBe(0);
  });
});
