import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { winnerOf } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { castsOf, type SpellCast } from '@axe/domain/rules5e/blows';
import { stopHolding } from '@axe/domain/rules5e/conditions';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { heal, hurt } from '@axe/domain/rules5e/harm';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { callUp, mightOf } from '@axe/domain/rules5e/summons';
import { perform } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, fightOut, rolls, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';

function told<K extends Beat['is']>(beats: Beat[], is: K): Extract<Beat, { is: K }>[] {
  return beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);
}

/** A caster of some level with the spells named, and a slot of every level for them. */
function caster(spells: string[], level = 9, more: Partial<Creature> = {}): Creature {
  const casting: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'int',
    dc: 15,
    bonus: 7,
    spells: spells.map((spell) => ({
      spell,
      slot: rulesShelf('5.2.1').spellOf(spell)?.level ?? rulesShelf('5.1').spellOf(spell)!.level,
    })),
    slots: { '1': 2, '2': 2, '3': 2, '4': 2, '5': 2, '6': 1, '7': 1, '8': 1, '9': 1 },
  };
  return dummy({ scores: [10, 10, 10, 18, 10, 10], cr: level, actions: [casting], ...more });
}

function castNamed(
  battle: Battle,
  id: string,
  spell: string,
  targets: string[],
  draw: Draw,
  level?: number,
  way?: string
): Beat[] {
  const fighter = fighterIn(battle, id);
  const use = castsOf(battle, fighter, 'action').find(
    ({ cast }) =>
      cast?.spell.id === spell &&
      (level === undefined || cast.level === level) &&
      (way === undefined || cast.way === way)
  );
  if (!use) throw new Error(`${spell} cannot be cast`);
  return perform(battle, fighter, use, { targets, at: fighter.at + 2 }, draw);
}

/** A spell as somebody would cast it at its own level, for one a fight has nobody cast. */
function castOf(edition: RulesEdition, id: string): SpellCast {
  const spell = rulesShelf(edition).spellOf(id)!;
  return { spell, known: { spell: id }, level: spell.level, dc: 15, bonus: 7, plus: 4 };
}

function calledIn(battle: Battle): Fighter[] {
  return battle.fighters.filter((one) => one.called);
}

describe('what a spell calls up', () => {
  it.each([
    ['cr-2', 1, 2],
    ['cr-1', 2, 1],
    ['cr-half', 4, 0.5],
    ['cr-quarter', 8, 0.25],
  ])('comes on the side of its caster, as many of the strongest as a way of the spell has (%s)', (way, count, cr) => {
    const battle = battleOf(
      [
        ['a', caster(['conjure-animals']), 5, 5],
        ['foe', dummy(), 12, 5],
      ],
      { edition: '5.1' }
    );
    const beats = castNamed(battle, 'a', 'conjure-animals', [], rolls([10, 20]), 3, way);
    const summoned = told(beats, 'summon');
    const called = calledIn(battle);

    expect(summoned).toHaveLength(count);
    expect(called.map(({ id }) => id)).toEqual(summoned.map(({ as }) => as));
    expect(new Set(called.map(({ at }) => at)).size).toBe(called.length);
    expect(called.every((one) => one.side === 'party' && one.calledBy === 'a')).toBe(true);
    expect(called.every((one) => one.creature.type === 'beast')).toBe(true);
    expect(called[0].effects).toEqual([{ name: 'conjure-animals', from: 'a', binds: true, held: true, turns: 600 }]);

    const beasts = rulesShelf('5.1').monsters.filter((one) => one.type === 'beast' && !one.swarm && one.cr <= cr);
    expect(called.map(({ creature }) => mightOf(creature))).toEqual(
      Array.from({ length: count }, () => Math.max(...beasts.map(mightOf)))
    );
  });

  it('are beasts that count as fey too, where the spell calls up fey spirits in the shape of beasts', () => {
    const battle = battleOf([['a', caster(['conjure-animals']), 5, 5]], { edition: '5.1' });
    castNamed(battle, 'a', 'conjure-animals', [], rolls([10, 20]), 3, 'cr-1');
    const all = calledIn(battle);
    expect(all).toHaveLength(2);
    for (const { creature, called } of all) {
      for (const one of [creature, battle.bestiary!.of(called!)!]) {
        expect([one.type, countsAsOneOf(one, ['fey']), countsAsOneOf(one, ['beast'])]).toEqual(['beast', true, true]);
        expect(countsAsOneOf(one, ['fiend'])).toBe(false);
      }
    }
  });

  it('calls up more of them from a slot above its own, by what the spell says of it', () => {
    const counted = (level: number): number => {
      const battle = battleOf([['a', caster(['conjure-animals']), 5, 5]], { edition: '5.1' });
      castNamed(battle, 'a', 'conjure-animals', [], rolls([10, 20]), level);
      return calledIn(battle).length;
    };
    expect(counted(5)).toBe(counted(3) * 2);
  });

  it('goes as its caster stops concentrating, and is no more', () => {
    const battle = battleOf(
      [
        ['a', caster(['conjure-animals']), 5, 5],
        ['foe', dummy(), 12, 5],
      ],
      { edition: '5.1' }
    );
    castNamed(battle, 'a', 'conjure-animals', [], rolls([10, 20]), 3);
    const called = calledIn(battle);

    const beats = stopHolding(battle, fighterIn(battle, 'a'));

    expect(told(beats, 'vanish').map(({ who }) => who)).toEqual(called.map(({ id }) => id));
    expect(called.every((one) => one.dead)).toBe(true);
  });

  it('goes at no hit points with nothing said of a death, and wins no fight by standing', () => {
    const battle = battleOf(
      [
        ['a', caster(['conjure-animals']), 5, 5],
        ['foe', dummy(), 12, 5],
      ],
      { edition: '5.1' }
    );
    castNamed(battle, 'a', 'conjure-animals', [], rolls([10, 20]), 3);
    const [one] = calledIn(battle);

    const beats = hurt(battle, one, [{ amount: 999, type: 'fire' }], { name: 'Fire' }, rolls());

    expect(told(beats, 'vanish')).toEqual([{ is: 'vanish', who: one.id }]);
    expect(told(beats, 'dead')).toEqual([]);
    expect(told(beats, 'down')).toEqual([]);

    fighterIn(battle, 'a').hp = 0;
    fighterIn(battle, 'a').dead = true;
    expect(winnerOf(battle)).toBe('foes');
  });

  it('is made by the level and the numbers of its caster where the spell has a stat block of its own', () => {
    const made = (level: number): Fighter => {
      const battle = battleOf([['a', caster(['summon-dragon']), 5, 5]]);
      fighterIn(battle, 'a').initiative = 14;
      castNamed(battle, 'a', 'summon-dragon', [], rolls(), level);
      return calledIn(battle)[0];
    };
    const [low, high] = [made(5), made(7)];

    expect(low.called).toMatchObject({ id: 'draconic-spirit', block: { level: 5, dc: 15, bonus: 7 } });
    expect(low.initiative).toBe(13.95);
    expect(high.creature.hp).toBeGreaterThan(low.creature.hp);
    expect(high.creature.ac).toBeGreaterThan(low.creature.ac);
    expect(battleOf([]).bestiary!.of(low.called!)).toEqual(low.creature);
  });

  it('turns on the side of its caster where the spell says so, once nobody holds it', () => {
    const battle = battleOf(
      [
        ['a', caster([]), 5, 5],
        ['foe', dummy(), 12, 5],
      ],
      { edition: '5.1' }
    );
    const summoner = fighterIn(battle, 'a');
    const cast = castOf('5.1', 'conjure-elemental');
    callUp(battle, summoner, cast, summoner.at + 2, rolls([10, 20]));
    summoner.holding = cast.spell.id;
    const [elemental] = calledIn(battle);
    expect(elemental.creature.type).toBe('elemental');

    const beats = stopHolding(battle, summoner);

    expect(beats).toContainEqual({ is: 'turnOn', who: elemental.id });
    expect(told(beats, 'vanish')).toEqual([]);
    expect(elemental.side).toBe('foes');
    expect(elemental.dead).toBeFalsy();
    expect(elemental.calledBy).toBeUndefined();
  });

  it('outlasts the fight it came in with what binds it, and goes when its time is up between fights', () => {
    const battle = battleOf([['a', caster([]), 5, 5]], { edition: '5.1' });
    const summoner = fighterIn(battle, 'a');
    callUp(battle, summoner, castOf('5.1', 'unseen-servant'), summoner.at + 1, rolls([10, 20]));
    const [servant] = calledIn(battle);
    expect(servant.effects).toMatchObject([{ name: 'unseen-servant', from: 'a', binds: true, turns: 600 }]);

    clearAfterFight(battle.fighters);
    expect(servant.effects).toHaveLength(1);

    expect(wearBetweenFights(battle, 599, rolls())).toEqual([]);
    expect(servant.dead).toBeFalsy();
    expect(wearBetweenFights(battle, 1, rolls())).toEqual([{ is: 'vanish', who: servant.id }]);
    expect(servant.dead).toBe(true);
  });

  it('keeps its caster holding the spell after a fight for as long as one it called stands', () => {
    const battle = battleOf([['a', caster(['conjure-animals']), 5, 5]], { edition: '5.1' });
    castNamed(battle, 'a', 'conjure-animals', [], rolls([10, 20]), 3);
    const summoner = fighterIn(battle, 'a');
    expect(summoner.holding).toBeDefined();

    clearAfterFight(battle.fighters);
    expect(summoner.holding).toBeDefined();

    clearAfterFight([summoner]);
    expect(summoner.holding).toBeUndefined();
  });
});

describe('a spell that turns somebody into another shape', () => {
  it('turns a foe who fails the save into the weakest beast, whose hit points go before its own', () => {
    const battle = battleOf(
      [
        ['a', caster(['polymorph']), 5, 5],
        ['foe', dummy({ hp: 40, cr: 3 }), 7, 5],
      ],
      { edition: '5.1' }
    );
    const foe = fighterIn(battle, 'foe');
    const own = foe.creature;

    const beats = castNamed(battle, 'a', 'polymorph', ['foe'], rolls([2, 20]));

    const [shape] = told(beats, 'shape');
    expect(shape).toMatchObject({ who: 'foe', name: 'polymorph', by: 'a' });
    expect(foe.creature.id).toBe(shape.into);
    expect(foe.creature.type).toBe('beast');
    expect(foe.unshaped).toBe(own);
    expect(foe.creature.cr).toBe(3);
    expect(foe.hp).toBe(40);
    const pool = foe.form!.hp!;
    const weakest = Math.min(
      ...rulesShelf('5.1')
        .monsters.filter((one) => one.type === 'beast' && !one.swarm && one.cr <= 3)
        .map(mightOf)
    );
    expect(mightOf(rulesShelf('5.1').monster(shape.into!))).toBe(weakest);

    const after = hurt(battle, foe, [{ amount: pool + 5, type: 'fire' }], { name: 'Fire' }, rolls());

    expect(told(after, 'shape')).toEqual([{ is: 'shape', who: 'foe', name: 'polymorph', into: null }]);
    expect(foe.creature).toBe(own);
    expect(foe.form).toBeUndefined();
    expect(foe.hp).toBe(35);
    expect(foe.effects.some((one) => one.shapes)).toBe(false);
  });

  it('leaves a foe who makes the save as it is', () => {
    const battle = battleOf([
      ['a', caster(['polymorph']), 5, 5],
      ['foe', dummy({ hp: 40, cr: 3 }), 7, 5],
    ]);
    const beats = castNamed(battle, 'a', 'polymorph', ['foe'], rolls([19, 20]));
    expect(told(beats, 'shape')).toEqual([]);
    expect(fighterIn(battle, 'foe').form).toBeUndefined();
  });

  it('turns a friend into the strongest beast that gets about there of no more than its own level, with no save', () => {
    const battle = battleOf([
      ['a', caster(['polymorph']), 5, 5],
      ['b', dummy({ cr: 5 }), 7, 5],
    ]);
    const beats = castNamed(battle, 'a', 'polymorph', ['b'], rolls());
    const [shape] = told(beats, 'shape');
    const beasts = rulesShelf('5.2.1').monsters.filter(
      ({ type, swarm, cr, speed }) => type === 'beast' && !swarm && cr <= 5 && (!speed.swim || speed.walk > 5)
    );

    expect(told(beats, 'save')).toEqual([]);
    expect(mightOf(rulesShelf('5.2.1').monster(shape.into!))).toBe(Math.max(...beasts.map(mightOf)));
    expect(shape.called).toBe(rulesShelf('5.2.1').monster(shape.into!).name);
  });

  it('gives the own shape back as the caster stops concentrating, and when its time is up between fights', () => {
    const shaped = (): { battle: Battle; friend: Fighter } => {
      const battle = battleOf([
        ['a', caster(['polymorph']), 5, 5],
        ['b', dummy({ cr: 5 }), 7, 5],
      ]);
      castNamed(battle, 'a', 'polymorph', ['b'], rolls());
      return { battle, friend: fighterIn(battle, 'b') };
    };
    const held = shaped();
    expect(told(stopHolding(held.battle, fighterIn(held.battle, 'a')), 'shape')).toEqual([
      { is: 'shape', who: 'b', name: 'polymorph', into: null },
    ]);
    expect(held.friend.creature.id).toBe('dummy');

    const timed = shaped();
    expect(wearBetweenFights(timed.battle, 599, rolls())).toEqual([]);
    expect(told(wearBetweenFights(timed.battle, 1, rolls()), 'shape')).toHaveLength(1);
    expect(timed.friend.creature.id).toBe('dummy');
  });

  it('mends the shape and not what is under it in the older edition, and what is under it in the newer', () => {
    const mended = (edition: RulesEdition): Fighter => {
      const battle = battleOf(
        [
          ['a', caster(['polymorph']), 5, 5],
          ['b', dummy({ cr: 5, hp: 40 }), 7, 5],
        ],
        { edition }
      );
      castNamed(battle, 'a', 'polymorph', ['b'], rolls());
      const friend = fighterIn(battle, 'b');
      friend.hp = 10;
      if (friend.form?.maxHp) friend.form.hp = friend.form.maxHp - 8;
      else friend.tempHp = 8;
      heal(battle, friend, 5, 'cure-wounds');
      return friend;
    };
    const older = mended('5.1');
    expect(older.hp).toBe(10);
    expect(older.form!.hp).toBe(older.form!.maxHp! - 3);
    const newer = mended('5.2.1');
    expect([newer.hp, newer.tempHp]).toEqual([15, 8]);
  });
});

describe('a hand that casts them', () => {
  it('is asked for a cell by a spell that calls one up, which comes there and nowhere else', () => {
    const battle = battleOf([
      ['a', caster(['summon-dragon']), 5, 5],
      ['foe', dummy(), 12, 5],
    ]);
    const mover = fighterIn(battle, 'a');
    const use = handUsesOf(battle, mover).find(({ name, slot }) => name === 'summon-dragon' && slot === 5)!;
    expect(use).toMatchObject({ asks: 'place', most: 1, sort: 'spell' });
    const at = mover.at + 4;

    const beats = doByHand(battle, mover, { key: use.key, at }, rolls())!;

    expect(told(beats, 'summon').map((one) => one.at)).toEqual([at]);
    expect(calledIn(battle).map((one) => one.at)).toEqual([at]);
  });

  it('is asked for anyone in reach by a spell that turns one into another shape, friend or foe', () => {
    const battle = battleOf([
      ['a', caster(['polymorph']), 5, 5],
      ['b', dummy({ cr: 5 }), 6, 5],
      ['foe', dummy({ cr: 3 }), 8, 5],
    ]);
    const mover = fighterIn(battle, 'a');
    const use = handUsesOf(battle, mover).find(({ name, form }) => name === 'polymorph' && form === 'brown-bear')!;
    expect(use).toMatchObject({ asks: 'anyone', most: 1 });
    const whom = prospectsOf(battle, mover, use.key, handReach(battle, mover)).map(({ who }) => who);
    expect(whom).toEqual(expect.arrayContaining(['b', 'foe']));

    const beats = doByHand(battle, mover, { key: use.key, targets: ['b'] }, rolls())!;
    expect(told(beats, 'shape')[0]).toMatchObject({ who: 'b' });
  });
});

describe('one who sees to itself', () => {
  it.each([1, 2])(
    'calls up what its spell calls where that is worth it, and those called up fight on its side to the end, by seed %i',
    (seed) => {
      const druid = caster(['conjure-animals']);
      for (const action of druid.actions!) if (action.kind === 'spells') action.slots = { '3': 2 };
      const battle = battleOf(
        [
          ['a', druid, 3, 5],
          ['foe1', dummy({ hp: 40 }), 12, 5],
          ['foe2', dummy({ hp: 40 }), 12, 7],
          ['foe3', dummy({ hp: 40 }), 12, 9],
        ],
        { edition: '5.1' }
      );
      const beats = fightOut(battle, seededDraw(seed), 8);
      const called = new Set(told(beats, 'summon').map(({ as }) => as));

      expect(called.size).toBeGreaterThan(0);
      expect(told(beats, 'attack').some(({ who, target }) => called.has(who) && target.startsWith('foe'))).toBe(true);
      expect(told(beats, 'attack').some(({ who, target }) => called.has(who) && target === 'a')).toBe(false);
      const standing = new Set<string>();
      for (const beat of beats) {
        if (beat.is === 'use' && beat.spell === 'conjure-animals') expect([...standing]).toEqual([]);
        if (beat.is === 'summon') standing.add(beat.as);
        if (beat.is === 'vanish') standing.delete(beat.who);
      }
    }
  );

  it('turns itself into something stronger by a spell that does so, once, and fights on in that shape', () => {
    const battle = battleOf([
      ['a', caster(['shapechange'], 17), 3, 5],
      ['foe1', dummy({ hp: 200, ac: 18 }), 6, 5],
    ]);
    const beats = fightOut(battle, seededDraw(3), 6);
    const shapes = told(beats, 'shape').filter(({ into }) => into !== null);

    expect(shapes).toHaveLength(1);
    expect(shapes[0]).toMatchObject({ who: 'a', name: 'shapechange' });
    expect(told(beats, 'attack').some(({ who, name }) => who === 'a' && name !== 'Club')).toBe(true);
  });
});
