import { type Battle, type Beat, type EffectOn, type Fighter, fighterFrom } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { giveBackMost, hasCondition } from '@axe/domain/rules5e/conditions';
import { die, hurt, inflict } from '@axe/domain/rules5e/harm';
import { restLong } from '@axe/domain/rules5e/resting';
import { endTurn } from '@axe/domain/rules5e/turn-bounds';
import { breakLoose, doPlain } from '@axe/domain/rules5e/uses';
import { fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { brought, does, HIT, type Met, met, ONE, TWENTY, under } from '@axe/testing/rules5e-met';

const conditionOf = ({ effects }: Fighter, name: string): EffectOn | undefined =>
  effects.find(({ condition }) => condition === name);
const nudge = (battle: Battle, who: Fighter): Beat[] =>
  hurt(battle, who, [{ amount: 1, type: 'fire' }], { by: 'friend', name: 'x' }, rolls());

describe('one held in a grip', () => {
  it('is restrained while it is grappled, and is free of both by the one check', () => {
    for (const [edition, monster, blow, dice] of [
      ['5.1', 'constrictor-snake', 'Constrict', HIT],
      ['5.1', 'giant-crocodile', 'Bite', HIT],
      ['5.2.1', 'crocodile', 'Bite', HIT],
      ['5.2.1', 'salamander', 'Constrict', ONE],
    ] as const) {
      const at = met(edition, monster);
      does(at, blow, dice);
      expect(under(at.a)).toEqual(['grappled', 'restrained']);
      breakLoose(at.battle, at.a, rolls(TWENTY));
      expect(under(at.a)).toEqual([]);
    }
  });

  it('is let go of as the one holding it dies or is laid low', () => {
    const slain = met('5.1', 'constrictor-snake');
    does(slain, 'Constrict', HIT);
    die(slain.battle, slain.foe, rolls());
    expect(under(slain.a)).toEqual([]);
    const poisoned = met('5.2.1', 'roper');
    does(poisoned, 'Tentacle', HIT);
    expect(under(poisoned.a)).toEqual(['grappled', 'poisoned']);
    inflict(
      poisoned.battle,
      poisoned.a,
      poisoned.foe,
      { conditions: [{ is: 'stunned', until: 'minute' }] },
      { name: 'x', by: 'a' },
      {},
      rolls()
    );
    expect(under(poisoned.a)).toEqual([]);
  });

  it('breaks loose of the grip alone, under what else the blow brought still', () => {
    const at = met('5.1', 'constrictor-snake');
    const given = {
      conditions: [
        { is: 'grappled' as const, escape: 10 },
        { is: 'poisoned' as const, until: 'minute' as const },
      ],
    };
    inflict(at.battle, at.foe, at.a, given, { name: 'x', by: 'foe' }, {}, rolls());
    breakLoose(at.battle, at.a, rolls(TWENTY));
    expect(under(at.a)).toEqual(['poisoned']);
  });

  it('is not restrained where it cannot be grappled', () => {
    const at = met('5.1', 'constrictor-snake', { conditionImmune: ['grappled'] });
    does(at, 'Constrict', HIT);
    expect(under(at.a)).toEqual([]);
  });
});

describe('one caught in a web', () => {
  it('tears itself loose with a check of strength alone', () => {
    const at = met('5.1', 'giant-spider', { scores: [10, 20, 10, 10, 10, 10], skills: { athletics: 9 } });
    does(at, 'Web', HIT);
    expect(under(at.a)).toEqual(['restrained']);
    const beats = breakLoose(at.battle, at.a, rolls([11, 20]));
    expect(beats).toEqual([expect.objectContaining({ is: 'save', ability: 'str', dc: 12, made: false })]);
    breakLoose(at.battle, at.a, rolls([12, 20]));
    expect(under(at.a)).toEqual([]);
  });
});

describe('one laid low by a poison', () => {
  it('is over it all with the save that ends the poison', () => {
    for (const [edition, blow, dice] of [
      ['5.1', 'Tentacles', [ONE]],
      ['5.2.1', 'Paralyzing Tentacles', [ONE]],
    ] as const) {
      const at = met(edition, 'chuul');
      inflict(
        at.battle,
        at.foe,
        at.a,
        { conditions: [{ is: 'grappled', escape: 14 }] },
        { name: 'Pincer', by: 'foe' },
        {},
        rolls()
      );
      does(at, blow, ...dice);
      expect(under(at.a)).toEqual(['grappled', 'paralyzed', 'poisoned']);
      endTurn(at.battle, at.a, rolls(TWENTY));
      expect(under(at.a)).toEqual(['grappled']);
    }
  });

  it('is asleep only where it fails its save by five or more, and wakes as it is hurt or shaken, poisoned still', () => {
    const awake = met('5.1', 'elf-drow');
    does(awake, 'Hand Crossbow', HIT, HIT, [1, 6], [9, 20]);
    expect(under(awake.a)).toEqual(['poisoned']);
    for (const wakes of [
      ({ battle, a }: Met) => nudge(battle, a),
      ({ battle }: Met) => doPlain(battle, fighterIn(battle, 'friend'), 'rouse', 'action', rolls(), 'a'),
    ]) {
      const at = met('5.1', 'elf-drow');
      does(at, 'Hand Crossbow', HIT, HIT, [1, 6], [8, 20]);
      expect(under(at.a)).toEqual(['poisoned', 'prone', 'unconscious']);
      wakes(at);
      expect(under(at.a)).toEqual(['poisoned', 'prone']);
      expect(conditionOf(at.a, 'poisoned')).toMatchObject({ until: 'hour' });
    }
  });

  it('is poisoned for as many minutes as the die has it where a homunculus bites the worse', () => {
    const at = met('5.1', 'homunculus');
    does(at, 'Bite', HIT, [1, 20], [7, 10]);
    expect(under(at.a)).toEqual(['poisoned', 'prone', 'unconscious']);
    expect(conditionOf(at.a, 'poisoned')).toMatchObject({ turns: 70 });
  });
});

describe('one breathed asleep', () => {
  it('wakes as it is hurt, or as somebody shakes it', () => {
    for (const [monster, minutes] of [
      ['brass-dragon-wyrmling', 1],
      ['young-brass-dragon', 5],
      ['adult-brass-dragon', 10],
    ] as const) {
      const at = met('5.1', monster);
      does(at, 'Sleep Breath', ONE, ONE);
      expect(conditionOf(at.a, 'unconscious')).toMatchObject({ until: 'hurt', turns: minutes * 10, shaken: true });
      nudge(at.battle, at.a);
      expect(hasCondition(at.a, 'unconscious')).toBe(false);
    }
  });

  it('is dazed first by the newer rules, and asleep as it fails again at the end of its turn', () => {
    const at = met('5.2.1', 'adult-brass-dragon');
    does(at, 'Sleep Breath', ONE, ONE);
    expect(under(at.a)).toEqual(['incapacitated']);
    endTurn(at.battle, at.a, rolls(ONE));
    expect(under(at.a)).toEqual(['prone', 'unconscious']);
    expect(conditionOf(at.a, 'unconscious')).toMatchObject({ until: 'hurt', turns: 100, shaken: true });
  });
});

describe('one turning to stone', () => {
  it('is restrained first, and stone as it fails again at the end of its turn, for a day or for good', () => {
    for (const [edition, monster, blow, lasts] of [
      ['5.1', 'gorgon', 'Petrifying Breath', undefined],
      ['5.1', 'cockatrice', 'Bite', 14400],
      ['5.2.1', 'cockatrice', 'Petrifying Bite', 14400],
      ['5.2.1', 'basilisk', 'Petrifying Gaze', undefined],
      ['5.2.1', 'medusa', 'Petrifying Gaze', undefined],
    ] as const) {
      const at = met(edition, monster);
      does(at, blow, ...(monster === 'cockatrice' ? [HIT, [1, 4] as const, ONE] : [ONE, ONE]));
      expect(under(at.a)).toEqual(['restrained']);
      endTurn(at.battle, at.a, rolls(ONE));
      expect(under(at.a)).toEqual(['petrified']);
      expect(conditionOf(at.a, 'petrified')?.turns).toBe(lasts);
    }
  });

  it('is over it where it makes the second save', () => {
    const at = met('5.2.1', 'gorgon');
    does(at, 'Petrifying Breath', ONE, ONE);
    endTurn(at.battle, at.a, rolls(TWENTY));
    expect(at.a.effects).toEqual([]);
  });
});

describe('what takes of the most hit points somebody has', () => {
  it('takes as many as the blow dealt where the save after it is failed, back again after a long rest', () => {
    const at = met('5.1', 'specter');
    does(at, 'Life Drain', HIT, [5, 6], [5, 6], [5, 6], ONE);
    const lost = 500 - at.a.hp;
    expect(lost).toBeGreaterThan(0);
    expect(at.a.maxHp).toBe(500 - lost);
    restLong(at.a, '5.1');
    expect([at.a.hp, at.a.maxHp]).toEqual([500, 500]);
  });

  it('takes them for good where a golem of clay does by the older rules, till a spell gives them back', () => {
    const at = met('5.1', 'clay-golem');
    does(at, 'Slam', HIT, [5, 10], [5, 10], ONE);
    const { maxHp } = at.a;
    expect(maxHp).toBe(485);
    const specter = fighterFrom('foe2', 'foes', rulesShelf('5.1').monster('specter'), at.foe.at, 1);
    at.battle.fighters.push(specter);
    does({ ...at, foe: specter }, 'Life Drain', HIT, [2, 6], [2, 6], [2, 6], ONE);
    expect([at.a.maxHp, at.a.sapped?.map(({ name, amount, till }) => [name, amount, till])]).toEqual([
      479,
      [
        ['Slam', 15, 'magic'],
        ['Life Drain', 6, 'rest'],
      ],
    ]);
    restLong(at.a, '5.1');
    expect([at.a.maxHp, at.a.hp, at.a.sapped?.map(({ name }) => name)]).toEqual([485, 485, ['Slam']]);
    expect([giveBackMost(at.a, () => true), at.a.maxHp, at.a.sapped]).toEqual([15, 500, undefined]);
  });

  it('takes none where the save is made', () => {
    const at = met('5.1', 'specter');
    does(at, 'Life Drain', HIT, [5, 6], [5, 6], [5, 6], TWENTY);
    expect(at.a.maxHp).toBe(500);
  });

  it('kills the one it leaves with none, though the harm left it lying down', () => {
    const at = met('5.1', 'specter', { hp: 9 });
    does(at, 'Life Drain', HIT, [3, 6], [3, 6], [3, 6], ONE);
    expect([at.a.dead, at.a.maxHp]).toEqual([true, 0]);
  });

  it('takes as much of it as one kind of harm of the bite came to, and gives as much to the vampire', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const at = brought(met(edition, 'vampire', { resists: ['necrotic'] }), 'restrained');
      at.foe.hp = 1;
      const [sapped] = does(at, 'Bite', edition === '5.1' ? HIT : ONE).filter(({ is }) => is === 'sapped');
      expect(sapped).toMatchObject({ who: 'a', name: 'Bite', amount: at.foe.hp - 1 });
      expect(500 - at.a.hp).toBeGreaterThan(500 - at.a.maxHp);
    }
  });

  it('takes them of one it brings down, and is kept from killing one death is warded off from', () => {
    const at = brought(met('5.2.1', 'succubus', { hp: 20 }), 'charmed');
    at.a.hp = 10;
    does(at, 'Draining Kiss');
    expect([at.a.hp, at.a.maxHp, at.a.dead]).toEqual([0, 5, undefined]);
    const warded = brought(met('5.2.1', 'succubus', { hp: 10 }), 'charmed');
    warded.a.tempHp = 50;
    warded.a.effects.push({ name: 'death-ward', from: 'a', boon: { wardsDeath: true } });
    does(warded, 'Draining Kiss');
    expect([warded.a.dead, warded.a.maxHp]).toEqual([undefined, 1]);
  });

  it('is what a kiss takes whether the save is made or failed', () => {
    for (const face of [ONE, TWENTY]) {
      const at = brought(met('5.2.1', 'succubus'), 'charmed');
      does(at, 'Draining Kiss', face);
      expect(at.a.hp).toBeLessThan(500);
      expect(at.a.maxHp).toBe(at.a.hp);
    }
  });
});

describe('what lies on one under another condition till it is hurt', () => {
  it('lasts for as long as that condition does, however long that is', () => {
    for (const [edition, id, name] of [
      ['5.1', 'elf-drow', 'Hand Crossbow'],
      ['5.2.1', 'pseudodragon', 'Sting'],
    ] as const) {
      const at = met(edition, id);
      does(at, name, ...(edition === '5.1' ? [HIT] : []), HIT, [3, edition === '5.1' ? 6 : 4], ONE);
      expect(under(at.a)).toEqual(['poisoned', 'prone', 'unconscious']);
      expect(at.a.effects.find(({ condition }) => condition === 'unconscious')?.turns).toBeUndefined();
      wearBetweenFights(at.battle, 599, rolls());
      expect(under(at.a)).toContain('unconscious');
      wearBetweenFights(at.battle, 1, rolls());
      expect(under(at.a)).toEqual(['prone']);
    }
  });
});
