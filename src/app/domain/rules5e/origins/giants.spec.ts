import { letFall } from '@axe/domain/rules5e/aloft';
import { answered } from '@axe/domain/rules5e/answering';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { strike, strikeThing } from '@axe/domain/rules5e/blows';
import { takeStep } from '@axe/domain/rules5e/choose';
import { conditionsOf, dropEffects, speedOf } from '@axe/domain/rules5e/conditions';
import { grant, hurt } from '@axe/domain/rules5e/harm';
import type { AttackAction, BoonGiven, Creature, DamageKind } from '@axe/domain/rules5e/rules-data';
import { thingIn } from '@axe/domain/rules5e/struck-things';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { actionNamed, breakLoose } from '@axe/domain/rules5e/uses';
import { sectionIdOf } from '@axe/domain/rules5e/wall-sections';
import { heldAs } from '@axe/domain/rules5e/weapons';
import { facing, handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesNames } from '@axe/testing/rules5e-fights';

type Giant = 'cloud' | 'fire' | 'frost' | 'hill' | 'stone' | 'storm';
const GIANTS: readonly Giant[] = ['cloud', 'fire', 'frost', 'hill', 'stone', 'storm'];
const BURN = 'Fire’s Burn';

const goliath = (giant: Giant, level = 5): Creature =>
  heroOf('barbarian', level, '5.2.1', { people: `goliath-${giant}` });
const namesOf = (all: readonly { name: string }[] | undefined): string[] => (all ?? []).map(({ name }) => name);

/** Has one strike the foe with its axe, which hits. */
const hit = (battle: Battle, who: Fighter, face = 15, damage = 7): Beat[] =>
  strike(
    battle,
    who,
    actionNamed(who, 'Greataxe') as AttackAction,
    fighterIn(battle, 'foe'),
    rolls([face, 20], [damage, 12], [damage, 12])
  );

/** Something dealt somebody by the foe, and all that comes of it. */
const dealt =
  (amount: number, by: string | null = 'foe', type: DamageKind = 'fire') =>
  (battle: Battle, draw = rolls()): Beat[] => {
    const from = { name: 'Blast', ...(by === null ? {} : { by }) };
    const beats = hurt(battle, fighterIn(battle, 'me'), [{ type, amount }], from, draw);
    return [...beats, ...answered(battle, beats, draw)];
  };

describe('a goliath', () => {
  it('is there by the newer rules alone, of each of the giants', () => {
    expect(heroOf('barbarian', 5, '5.1', { people: 'goliath-fire' }).origin?.people).toBe('half-orc');
    for (const giant of GIANTS)
      for (const role of ['barbarian', 'wizard'] as const)
        expect(heroOf(role, 5, '5.2.1', { people: `goliath-${giant}` }).origin?.people).toBe(`goliath-${giant}`);
  });

  it('is as strong as an orc, walks faster, sees no better in the dark, and has nothing of one about it', () => {
    const one = goliath('fire', 1);
    expect([one.origin, one.speed.walk, one.senses]).toEqual([
      { people: 'goliath-fire', past: 'soldier' },
      35,
      undefined,
    ]);
    expect(one.scores).toEqual(heroOf('barbarian', 1).scores);
    expect(goliath('fire').speed.walk).toBe(45);
    expect(namesOf(one.traits)).toEqual(expect.arrayContaining(['Powerful Build', BURN]));
    expect(namesOf(one.traits)).not.toContain('Relentless Endurance');
    expect(namesOf(one.bonus)).not.toContain('Adrenaline Rush');
  });

  it('has the boon of the one giant it is descended from, as often as its proficiency bonus', () => {
    const boons = {
      cloud: 'Cloud’s Jaunt',
      fire: BURN,
      frost: 'Frost’s Chill',
      hill: 'Hill’s Tumble',
      stone: 'Stone’s Endurance',
      storm: 'Storm’s Thunder',
    } as const;
    for (const giant of GIANTS) {
      const one = goliath(giant, 9);
      const all = [...(one.traits ?? []), ...(one.bonus ?? []), ...(one.reactions ?? [])];
      const own = all.filter(({ name }) => Object.values<string>(boons).includes(name));
      expect([...new Set(namesOf(own))]).toEqual([boons[giant]]);
      expect(own.flatMap(({ perDay }) => perDay ?? [])).toEqual([4]);
    }
  });
});

describe('what a goliath is told of', () => {
  it('is there in Japanese down to the last word', () => {
    const { told, traits, actions, spells } = rulesNames();
    const lost = GIANTS.flatMap((giant) => {
      const one = goliath(giant, 20);
      const doings = [...(one.bonus ?? []), ...(one.reactions ?? [])];
      const texts = [...(one.traits ?? []), ...doings].map(({ text }) => text);
      return [
        ...texts.filter((text) => text !== '' && !told[text]),
        ...namesOf(one.traits).filter((name) => !traits[name]),
        ...namesOf(doings).filter((name) => !actions[heldAs(name)]),
        ...doings.flatMap((deed) => (deed.kind === 'spells' ? deed.spells.map(({ spell }) => spell) : [])),
      ].filter((name) => !spells[name]);
    });
    expect(lost).toEqual([]);
  });
});

describe('the boon of a cloud giant', () => {
  it('takes it up to 30 feet through the air to where it sees, for its bonus action', () => {
    const { battle, me } = facing(goliath('cloud'));
    const [use] = offered(battle, me, 'Cloud’s Jaunt');
    expect(use).toMatchObject({ asks: 'place', left: 3 });
    handDoes(battle, me, 'Cloud’s Jaunt', { at: 5 * 20 + 11 });
    expect([me.at, me.spent.bonus, me.used]).toEqual([5 * 20 + 11, true, { 'Cloud’s Jaunt': 1 }]);
    expect(offered(battle, me, 'Cloud’s Jaunt').some(({ isReady }) => isReady)).toBe(false);
  });

  it('brings it to a foe out of its reach where it is left to itself', () => {
    const one = goliath('cloud');
    const battle = battleOf([
      ['me', { ...one, actions: one.actions?.filter(({ name }) => name === 'Greataxe') }, 2, 5],
      ['foe', dummy({ hp: 60 }), 16, 5],
    ]);
    const me = fighterIn(battle, 'me');
    me.used['Rage'] = 9;
    const beats = Array.from({ length: 12 }, () => takeStep(battle, me, rolls()) ?? []).flat();
    expect(beats).toContainEqual(expect.objectContaining({ is: 'use', who: 'me', name: 'Cloud’s Jaunt' }));
  });
});

describe('the boon of a fire giant', () => {
  it('deals whom it hit 1d10 fire damage more, twice the dice of it for a critical hit', () => {
    for (const [face, dice, sum] of [
      [15, 1, 6],
      [20, 2, 12],
    ]) {
      const { battle, me } = facing(goliath('fire'));
      expect(offered(battle, me, BURN)).toEqual([]);
      hit(battle, me, face);
      const beats = handDoes(
        battle,
        me,
        'fires-burn',
        {},
        rolls(...Array.from({ length: dice }, () => [6, 10] as const))
      );
      expect(dealtTo(beats, 'foe')).toEqual({ fire: sum });
      expect([me.used[BURN], me.spent.bonus ?? false]).toEqual([1, false]);
    }
  });

  it('is there for a hit that dealt damage alone', () => {
    const { battle, me } = facing(goliath('fire'), '5.2.1', { immune: ['slashing'] });
    hit(battle, me);
    expect(offered(battle, me, 'fires-burn').some(({ isReady }) => isReady)).toBe(false);
  });

  it('burns a thing it struck as well', () => {
    const { battle, me } = facing(goliath('fire'));
    const [key, cell] = [1, 4 * 20 + 5];
    battle.standing.push({
      spell: 'wall-of-ice',
      from: 'foe',
      level: 6,
      dc: 15,
      bonus: 7,
      plus: 4,
      turns: 100,
      wall: { key, form: 'straight', high: 10, cells: [cell], sections: [{ cells: [cell], hp: 30 }] },
    });
    const wall = sectionIdOf('wall-of-ice', key, 0);
    strikeThing(
      battle,
      me,
      actionNamed(me, 'Greataxe') as AttackAction,
      thingIn(battle, wall)!,
      rolls([15, 20], [7, 12])
    );
    const beats = handDoes(battle, me, 'fires-burn', {}, rolls([3, 10]));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'struck', who: wall, amount: 6 }));
  });
});

describe('the boon of a frost giant', () => {
  it('deals 1d6 cold damage more and slows whom it hit by 10 feet till its own next turn', () => {
    const { battle, me, foe } = facing(goliath('frost'));
    const was = speedOf(battle, foe);
    hit(battle, me);
    expect(dealtTo(handDoes(battle, me, 'frosts-chill', {}, rolls([4, 6])), 'foe')).toEqual({ cold: 4 });
    expect(speedOf(battle, foe)).toBe(was - 10);
    me.spent = freshTurn();
    beginTurn(battle, me, rolls());
    expect(speedOf(battle, foe)).toBe(was);
  });
});

describe('the boon of a hill giant', () => {
  it('knocks down whom it hit with no save, and nobody larger than Large', () => {
    const { battle, me, foe } = facing(goliath('hill'));
    hit(battle, me);
    handDoes(battle, me, 'hills-tumble');
    expect(conditionsOf(foe)).toContain('prone');

    const { battle: other, me: one } = facing(goliath('hill'), '5.2.1', { size: 'huge' });
    hit(other, one);
    expect(offered(other, one, 'hills-tumble').some(({ isReady }) => isReady)).toBe(false);
  });
});

describe('the boon of a stone giant', () => {
  const NAME = 'Stone’s Endurance';
  const make = (): Battle => facing(goliath('stone')).battle;

  it('takes 1d12 and its constitution off what it is dealt, by whatever it is, for its reaction', () => {
    for (const by of ['foe', null]) {
      const { done, asked, battle } = askedThrough(make, dealt(20, by), rolls([8, 12]), [NAME]);
      expect(asked[0].about).toMatchObject({ is: 'damage', at: 'me', total: 20 });
      expect(asked[0].options).toEqual([{ id: NAME, name: NAME, dice: '-1d12+3', reaction: true, left: 3 }]);
      expect(dealtTo(done, 'me')).toEqual({ fire: 9 });
      expect([fighterIn(battle, 'me').reacted, fighterIn(battle, 'me').used]).toEqual([true, { [NAME]: 1 }]);
    }
  });

  it('comes off before what halves it, and spares it a fall as well', () => {
    const under = (boon: BoonGiven) => (): Battle => {
      const battle = make();
      fighterIn(battle, 'me').effects.push({ name: 'x', from: 'me', boon });
      return battle;
    };
    const { done, asked } = askedThrough(under({ resists: ['fire'] }), dealt(20), rolls([7, 12]), [NAME]);
    expect([dealtTo(done, 'me'), asked[0].about]).toMatchObject([{ fire: 5 }, { total: 10 }]);
    expect(askedThrough(under({ immune: ['fire'] }), dealt(20), rolls(), [NAME]).asked).toEqual([]);
    const fall = askedThrough(
      make,
      (battle, draw) => {
        fighterIn(battle, 'me').up = 30;
        return letFall(battle, draw);
      },
      rolls([4, 6], [4, 6], [4, 6], [9, 12]),
      [NAME]
    );
    expect(fall.asked).toHaveLength(1);
    expect(dealtTo(fall.done, 'me')).toEqual({ bludgeoning: 0 });
  });

  it('is there no more once it was used as often as it may be, nor for hit points lost', () => {
    const spent = askedThrough(
      () => {
        const battle = make();
        fighterIn(battle, 'me').used[NAME] = 3;
        return battle;
      },
      dealt(20),
      rolls()
    );
    expect(spent.asked).toEqual([]);
    const lost = askedThrough(
      make,
      (battle, draw) =>
        hurt(battle, fighterIn(battle, 'me'), [{ type: 'necrotic', amount: 20 }], { name: 'x', loss: true }, draw),
      rolls()
    );
    expect(lost.asked).toEqual([]);
  });

  it('is kept for harm worth it by one left to itself', () => {
    for (const [amount, takes] of [
      [2, false],
      [12, true],
    ] as const) {
      const battle = make();
      dealt(amount)(battle, rolls([8, 12]));
      expect(fighterIn(battle, 'me').reacted === true).toBe(takes);
    }
  });
});

describe('the boon of a storm giant', () => {
  const make =
    (col: number, over: Partial<Creature> = {}) =>
    (): Battle =>
      battleOf([
        ['me', goliath('storm'), 2, 5],
        ['foe', dummy({ hp: 60, ...over }), col, 5],
      ]);
  const ID = 'storms-thunder@Storm’s Thunder';

  it('deals 1d8 thunder damage to whoever hurt it within 60 feet, seen or not, with no save', () => {
    for (const isHidden of [false, true]) {
      const hidden = (): Battle => {
        const battle = make(14)();
        if (isHidden)
          fighterIn(battle, 'foe').effects.push({
            name: 'x',
            from: 'foe',
            condition: 'invisible',
          } as Fighter['effects'][0]);
        return battle;
      };
      const { done, asked, battle } = askedThrough(hidden, dealt(5), rolls([6, 8]), [ID]);
      expect(asked.map(({ about }) => about.is)).toEqual(['harmed']);
      expect(dealtTo(done, 'foe')).toEqual({ thunder: 6 });
      expect(fighterIn(battle, 'me').used).toEqual({ 'Storm’s Thunder': 1 });
    }
  });

  it('is not there for harm that comes from farther off, or from nobody', () => {
    expect(askedThrough(make(15), dealt(5), rolls()).asked).toEqual([]);
    expect(askedThrough(make(5), dealt(5, null), rolls()).asked).toEqual([]);
  });

  it('is turned on a foe by one left to itself', () => {
    const battle = make(5)();
    expect(dealtTo(dealt(5)(battle, rolls([3, 8])), 'foe')).toEqual({ thunder: 3 });
  });
});

describe('the large form of a goliath', () => {
  const alone = () => {
    const at = facing(goliath('fire'));
    at.battle.fighters = at.battle.fighters.filter(({ id }) => id !== 'friend');
    return at;
  };
  const grown = () => {
    const at = alone();
    handDoes(at.battle, at.me, 'Large Form');
    return at;
  };

  it('is there from level 5, once between two long rests', () => {
    expect(namesOf(goliath('fire', 4).bonus)).not.toContain('Large Form');
    const { battle, me } = grown();
    expect(offered(battle, me, 'Large Form').some(({ isReady }) => isReady)).toBe(false);
    expect(me.used['Large Form']).toBe(1);
  });

  it('has it be Large, its blows as they were, 10 feet faster and the better at checks of strength', () => {
    const plain = facing(goliath('fire'));
    const { battle, me } = grown();
    expect([me.creature.size, me.span]).toEqual(['large', 2]);
    expect(actionNamed(me, 'Greataxe')).toEqual(actionNamed(plain.me, 'Greataxe'));
    expect(speedOf(battle, me)).toBe(speedOf(plain.battle, plain.me) + 10);
    expect(me.effects[0]).toMatchObject({ boon: { checksWell: ['str'] }, turns: 100 });
  });

  it('is ended as it likes at no action, and leaves it as it was', () => {
    const { battle, me } = grown();
    me.spent.bonus = true;
    handDoes(battle, me, 'End Large Form');
    expect([me.creature.size, me.span, me.effects, me.ungrown]).toEqual(['medium', 1, [], undefined]);
  });

  it('is not taken on where there is no space for it', () => {
    const { battle, me } = facing(goliath('fire'));
    battle.fighters.push(
      ...battleOf([
        ['w1', dummy(), 5, 4],
        ['w2', dummy(), 5, 6],
        ['w3', dummy(), 4, 4],
        ['w4', dummy(), 6, 6],
      ]).fighters
    );
    expect(offered(battle, me, 'Large Form').some(({ isReady }) => isReady)).toBe(false);
  });

  it('goes with what enlarges one besides, whichever comes first and whichever ends first', () => {
    const ENLARGED = 'enlarge-reduce';
    const as = ({ creature, span }: Fighter) => {
      const axe = creature.actions?.find(({ name }) => name === 'Greataxe') as AttackAction;
      return [creature.size, span, axe.hit?.damage?.[0].dice];
    };
    const first = grown();
    grant(first.battle, first.me, { grows: true }, { name: ENLARGED, by: 'me' }, rolls());
    expect(as(first.me)).toEqual(['huge', 3, '2d12+4']);
    expect(dropEffects(first.me, ({ name }) => name === 'Large Form')).toContainEqual({
      is: 'grow',
      who: 'me',
      span: 2,
    });
    expect(as(first.me)).toEqual(['large', 2, '2d12+4']);
    dropEffects(first.me, ({ name }) => name === ENLARGED);
    expect(as(first.me)).toEqual(['medium', 1, '1d12+4']);

    const { battle, me } = alone();
    grant(battle, me, { grows: true }, { name: ENLARGED, by: 'me' }, rolls());
    handDoes(battle, me, 'Large Form');
    expect(as(me)).toEqual(['large', 2, '2d12+4']);
    dropEffects(me, ({ name }) => name === ENLARGED);
    expect(as(me)).toEqual(['large', 2, '1d12+4']);
  });
});

describe('the build of a goliath', () => {
  it('has it make the checks to end a grapple with advantage, and no other to break loose', () => {
    for (const [condition, mode] of [
      ['grappled', 'advantage'],
      ['restrained', 'plain'],
    ] as const) {
      const { battle, me } = facing(goliath('fire'));
      me.effects.push({ name: 'Hold', from: 'foe', condition, escape: 12 });
      const [beat] = breakLoose(battle, me, rolls([3, 20], [14, 20]));
      expect(beat).toMatchObject({ is: 'save', check: true, roll: { mode } });
    }
  });
});
