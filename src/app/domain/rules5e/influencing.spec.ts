import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { winnerOf } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { INFLUENCE } from '@axe/domain/rules5e/deed-names';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import { chanceToSway, leaningOf, mayUrge, urgingCheckOf, urgingsOf } from '@axe/domain/rules5e/influencing';
import type { ConditionName, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { handDoes, offered } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const TALKER = { hp: 40, skills: { persuasion: 5, 'animal-handling': 4 } };

function parley(edition: RulesEdition = '5.2.1', foe: Partial<Creature> = {}): Battle {
  const battle = battleOf(
    [
      ['me', dummy(TALKER), 5, 5],
      ['pal', dummy({ hp: 40 }), 5, 7],
      ['foe', dummy({ hp: 40, ...foe }), 9, 5],
      ['foe-2', dummy({ hp: 40, ...foe }), 12, 5],
    ],
    { edition, ground: openGround(30, 12) }
  );
  battle.turn = 'me';
  return battle;
}

/** A fight in which the foe nearest has half its hit points left. */
function wavering(edition: RulesEdition = '5.2.1', foe: Partial<Creature> = {}): Battle {
  const battle = parley(edition, foe);
  fighterIn(battle, 'foe').hp = 20;
  return battle;
}

const me = (battle: Battle): Fighter => fighterIn(battle, 'me');
const foe = (battle: Battle): Fighter => fighterIn(battle, 'foe');

function under(fighter: Fighter, condition: ConditionName, from = 'me'): void {
  fighter.effects.push({ name: 'x', from, condition });
}

function urge(battle: Battle, draw: Draw, skill = 'persuasion'): Beat[] {
  return handDoes(battle, me(battle), INFLUENCE, { targets: ['foe'] }, draw, ({ way }) => way === skill);
}

const boonOf = (one: Fighter) => one.effects.find(({ name }) => name === INFLUENCE)?.boon;

describe('the ways there are to urge a creature', () => {
  it('are those of the table of the newer rules, coaxing done with beasts and monstrosities alone', () => {
    const human = parley();
    expect(urgingsOf(human, me(human))).toEqual(['persuasion', 'intimidation', 'deception', 'performance']);
    const wolves = parley('5.2.1', { type: 'beast', tongues: [] });
    expect(urgingsOf(wolves, me(wolves))).toEqual(['intimidation', 'performance', 'animal-handling']);
    expect(offered(wolves, me(wolves), INFLUENCE).map(({ way, asks }) => [way, asks])).toEqual([
      ['intimidation', 'foe'],
      ['performance', 'foe'],
      ['animal-handling', 'foe'],
    ]);
  });

  it('are what the older talk others round with', () => {
    const battle = parley('5.1');
    expect(urgingsOf(battle, me(battle))).toEqual(['persuasion', 'intimidation', 'deception']);
  });

  it('take somebody near enough that is aware of who speaks, and words it understands', () => {
    const battle = parley();
    under(foe(battle), 'deafened');
    expect(mayUrge(battle, me(battle), foe(battle), 'persuasion')).toBe(false);
    expect(mayUrge(battle, me(battle), foe(battle), 'intimidation')).toBe(true);
    under(foe(battle), 'blinded');
    expect(mayUrge(battle, me(battle), foe(battle), 'intimidation')).toBe(false);
    const far = parley();
    foe(far).at = 5 * 30 + 17;
    expect(mayUrge(far, me(far), foe(far), 'persuasion')).toBe(true);
    foe(far).at++;
    expect(mayUrge(far, me(far), foe(far), 'persuasion')).toBe(false);
  });

  it('are for the monsters of the other side that fight for themselves', () => {
    const battle = parley();
    expect(mayUrge(battle, me(battle), fighterIn(battle, 'pal'), 'persuasion')).toBe(false);
    expect(mayUrge(battle, foe(battle), me(battle), 'persuasion')).toBe(false);
    foe(battle).calledBy = 'foe-2';
    expect(mayUrge(battle, me(battle), foe(battle), 'persuasion')).toBe(false);
  });
});

describe('how a creature takes to being urged', () => {
  const leans = (battle: Battle): string[] =>
    (['leave', 'stop'] as const).map((to) => leaningOf(battle, me(battle), foe(battle), to));

  it('is not at all while it has the better of it', () => {
    const battle = parley();
    expect(leans(battle)).toEqual(['unwilling', 'unwilling']);
    foe(battle).hp = 21;
    expect(leans(battle)).toEqual(['unwilling', 'unwilling']);
  });

  it.each<[string, (battle: Battle) => void]>([
    ['with half its hit points left', (battle) => (foe(battle).hp = 20)],
    ['afraid', (battle) => under(foe(battle), 'frightened')],
    ['charmed by whoever urges it', (battle) => under(foe(battle), 'charmed')],
    ['with half its side down', (battle) => Object.assign(fighterIn(battle, 'foe-2'), { hp: 0, dead: true })],
  ])('takes some convincing %s', (_, make) => {
    const battle = parley();
    make(battle);
    expect(leans(battle)).toEqual(['hesitant', 'hesitant']);
  });

  it('is gladly, to leave, both hurt and afraid, and to stop with nothing against whoever says so', () => {
    const battle = wavering();
    under(foe(battle), 'frightened');
    expect(leans(battle)).toEqual(['willing', 'hesitant']);
    const calm = parley();
    foe(calm).effects.push({ name: 'calm-emotions', from: 'me', boon: { indifferentTo: ['me'], stirredBy: 'harm' } });
    expect(leans(calm)).toEqual(['hesitant', 'willing']);
  });

  it('is not at all where its maker or its hunger moves it, unless it has its wits', () => {
    const mindless = wavering('5.2.1', { type: 'undead', scores: [10, 10, 10, 7, 10, 10] });
    expect(leans(mindless)).toEqual(['unwilling', 'unwilling']);
    const lich = wavering('5.2.1', { type: 'undead', scores: [10, 10, 10, 8, 10, 10] });
    expect(leans(lich)).toEqual(['hesitant', 'hesitant']);
  });
});

describe('the check urging a creature takes', () => {
  it('is against fifteen or its Intelligence, the worse for its being hostile, by the newer rules', () => {
    const battle = wavering();
    expect(urgingCheckOf(battle, me(battle), foe(battle), 'persuasion')).toMatchObject({
      ability: 'cha',
      dc: 15,
      better: 0,
      worse: 1,
    });
    const sage = wavering('5.2.1', { scores: [10, 10, 10, 18, 10, 10] });
    expect(urgingCheckOf(sage, me(sage), foe(sage), 'persuasion').dc).toBe(18);
    expect(chanceToSway(battle, me(battle), foe(battle), 'persuasion')).toBeCloseTo(0.55 ** 2);
  });

  it('is better for whoever charmed it, and no worse with one that bears it no ill will', () => {
    const battle = parley();
    under(foe(battle), 'charmed');
    expect(urgingCheckOf(battle, me(battle), foe(battle), 'persuasion')).toMatchObject({ better: 1, worse: 0 });
    expect(urgingCheckOf(battle, fighterIn(battle, 'pal'), foe(battle), 'persuasion')).toMatchObject({
      better: 0,
      worse: 1,
    });
  });

  it('is better for one that wears perfume, with a person beside it that has nothing against it', () => {
    const better = (skill: string, type: 'humanoid' | 'beast' = 'humanoid'): (number | undefined)[] => {
      const battle = parley('5.2.1', { type });
      const [by, target] = [me(battle), foe(battle)];
      by.at = target.at - 1;
      const told = (): number | undefined => urgingCheckOf(battle, by, target, skill).better;
      target.effects.push({ name: 'x', from: 'me', boon: { indifferentTo: ['me'] } });
      const bare = told();
      by.effects.push({ name: 'gear/perfume/dab', from: 'me', boon: { scented: true } });
      const near = told();
      target.effects = [];
      const hostile = told();
      target.effects.push({ name: 'x', from: 'me', boon: { indifferentTo: ['me'] } });
      by.at = target.at - 2;
      return [near, bare, hostile, told()];
    };
    const no = [0, 0, 0, 0];
    expect([better('persuasion'), better('intimidation'), better('persuasion', 'beast')]).toEqual([
      [1, 0, 0, 0],
      no,
      no,
    ]);
  });

  it('is against twenty by the older, no worse for whom it is made with', () => {
    const battle = wavering('5.1');
    expect(urgingCheckOf(battle, me(battle), foe(battle), 'intimidation')).toMatchObject({
      dc: 20,
      better: 0,
      worse: 0,
    });
  });

  it('is told beforehand to whoever takes it up', () => {
    const battle = wavering();
    const key = handUsesOf(battle, me(battle)).find(({ name, way }) => name === INFLUENCE && way === 'persuasion')!.key;
    const told = prospectsOf(battle, me(battle), key, handReach(battle, me(battle)));
    expect(told.map(({ who }) => who)).toEqual(['foe', 'foe-2']);
    expect(told[0]).toMatchObject({ is: 'frees', check: { ability: 'cha', skill: 'persuasion', dc: 15 } });
    expect(told[0].chance).toBeCloseTo(0.55 ** 2);
    expect(told[1].chance).toBe(0);
  });
});

describe.each(EDITIONS)('urging a creature, %s', (edition) => {
  it('takes the action, and has one that is convinced leave till its foes harm it', () => {
    const battle = wavering(edition);
    const beats = urge(battle, rolls([20, 20], [20, 20]));
    expect(me(battle).spent.action).toBe(true);
    expect(beats[0]).toEqual({ is: 'use', who: 'me', name: INFLUENCE, as: 'action', targets: ['foe'] });
    expect(beats[1]).toMatchObject({ is: 'save', who: 'me', name: INFLUENCE, made: true, check: true });
    expect(beats).toContainEqual({ is: 'urged', who: 'foe', by: 'me', to: 'leave', heeds: true });
    expect(boonOf(foe(battle))?.obeys).toBe('leave');
    const at = foe(battle).at;
    const turn = beginTurn(battle, foe(battle), rolls());
    expect(turn).toContainEqual({ is: 'obey', who: 'foe', from: 'me', name: INFLUENCE, word: 'leave' });
    expect(foe(battle).at).toBeGreaterThan(at);
    hurt(battle, foe(battle), [{ type: 'fire', amount: 1 }], { by: 'me', name: 'x' }, rolls());
    expect(boonOf(foe(battle))).toBeUndefined();
  });

  it('comes to nothing where the check fails, and is not tried again that way by the same one', () => {
    const battle = wavering(edition);
    const beats = urge(battle, rolls([2, 20], [2, 20]));
    expect(beats).toContainEqual({ is: 'urged', who: 'foe', by: 'me', to: 'leave', heeds: false });
    expect(boonOf(foe(battle))).toBeUndefined();
    expect(mayUrge(battle, me(battle), foe(battle), 'persuasion')).toBe(false);
    expect(mayUrge(battle, me(battle), foe(battle), 'intimidation')).toBe(true);
    expect(mayUrge(battle, fighterIn(battle, 'pal'), foe(battle), 'persuasion')).toBe(true);
  });

  it('is not rolled for with one that never would, which may be urged that way later', () => {
    const battle = parley(edition);
    const beats = urge(battle, rolls([20, 20], [20, 20]));
    expect(beats.map(({ is }) => is)).toEqual(['use', 'urged']);
    expect(beats[1]).toMatchObject({ heeds: false });
    expect(mayUrge(battle, me(battle), foe(battle), 'persuasion')).toBe(true);
  });

  it('asks whoever does it what it is urged to do, and has it fight no more where that is so', () => {
    const doing = (battle: Battle, draw: Draw): Beat[] | null => {
      const { key } = handUsesOf(battle, me(battle)).find(
        ({ name, way }) => name === INFLUENCE && way === 'persuasion'
      )!;
      return doByHand(battle, me(battle), { key, targets: ['foe'] }, draw);
    };
    const { battle, asked } = askedThrough(() => wavering(edition), doing, rolls([20, 20], [20, 20]), ['stop']);
    expect(asked.map(({ who, about }) => [who, about.is, about.at])).toEqual([['me', 'urges', 'foe']]);
    expect(boonOf(foe(battle))).toMatchObject({ obeys: 'desist', noOpportunity: true });
  });

  it('has the fight over once everybody left was talked out of it', () => {
    const battle = wavering(edition);
    urge(battle, rolls([20, 20], [20, 20]));
    expect(winnerOf(battle)).toBeNull();
    Object.assign(fighterIn(battle, 'foe-2'), { hp: 0, dead: true });
    expect(winnerOf(battle)).toBe('party');
  });
});

describe('those who settle it for themselves', () => {
  const steps = (battle: Battle, who: string): Beat[] => {
    const beats = beginTurn(battle, fighterIn(battle, who), rolls());
    for (let step = takeStep(battle, fighterIn(battle, who), rolls()); step;) {
      beats.push(...step);
      step = takeStep(battle, fighterIn(battle, who), rolls());
    }
    return beats;
  };

  it('urge a creature that is sure to heed it, where that is worth more than a blow', () => {
    const battle = parley('5.2.1', { hp: 100 });
    Object.assign(foe(battle), { hp: 50 });
    under(foe(battle), 'frightened', 'pal');
    const beats = steps(battle, 'me');
    expect(beats).toContainEqual({ is: 'urged', who: 'foe', by: 'me', to: 'leave', heeds: true });
  });

  it('strike a creature that never would', () => {
    const battle = parley();
    expect(steps(battle, 'me').some(({ is }) => is === 'urged')).toBe(false);
  });

  it('leave one that was talked out of it alone while another fights on, and let it go', () => {
    const battle = wavering();
    urge(battle, rolls([20, 20], [20, 20]));
    fighterIn(battle, 'pal').at = foe(battle).at - 1;
    battle.turn = 'pal';
    const struck = steps(battle, 'pal').flatMap((beat) => (beat.is === 'attack' ? [[beat.who, beat.target]] : []));
    expect(struck[0]).toEqual(['pal', 'foe-2']);
    expect(struck.flat()).not.toContain('foe');
    battle.turn = 'foe';
    expect(steps(battle, 'foe').some(({ is }) => is === 'attack')).toBe(false);
  });
});
