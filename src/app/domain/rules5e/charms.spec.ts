import type { Fighter } from '@axe/domain/rules5e/battle';
import { canReact, freshTurn } from '@axe/domain/rules5e/battle';
import { feetBetween, wayTo } from '@axe/domain/rules5e/battle-ground';
import { strike } from '@axe/domain/rules5e/blows';
import { bestAim, takeLegendary, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { askSaves, bring, die, hurt } from '@axe/domain/rules5e/harm';
import type { AttackAction, ConditionGiven, RulesEdition, SaveAsked } from '@axe/domain/rules5e/rules-data';
import { takeSides } from '@axe/domain/rules5e/swaying';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { rolls } from '@axe/testing/rules5e-fights';
import { does, doesTo, HIT, type Met, met, ONE, TWENTY, under, useOf } from '@axe/testing/rules5e-met';

const HUMANOID = { type: 'humanoid' as CreatureType };

/** Whose side one fights for now, and whose it is by itself where that is another. */
const sidesOf = ({ side, home }: Fighter): (string | undefined)[] => [side, home];

/** Hurts somebody for a point, by somebody's doing. */
const hurtBy = ({ battle }: Met, target: Fighter, by: string, ...dice: Parameters<typeof rolls>) =>
  hurt(battle, target, [{ type: 'slashing', amount: 1 }], { by, name: 'x' }, rolls(...dice));

/** What a monster has made of `a`, failing its save. */
function charmedBy(edition: RulesEdition, monster: string, name: string, friend = {}): Met {
  const at = met(edition, monster, HUMANOID, { friend: { ...HUMANOID, ...friend } });
  does(at, name, ONE);
  at.foe.spent = freshTurn();
  return at;
}

describe('one an aboleth has made its own', () => {
  it('fights for it and takes no reactions, by the older rules, till it saves as it is hurt', () => {
    const at = charmedBy('5.1', 'aboleth', 'Enslave');
    expect([sidesOf(at.a), canReact(at.a)]).toEqual([['foes', 'party'], false]);
    expect(hurtBy(at, at.a, 'friend', ONE).some((beat) => beat.is === 'save')).toBe(true);
    expect(sidesOf(at.a)).toEqual(['foes', 'party']);
    hurtBy(at, at.a, 'friend', TWENTY);
    expect([sidesOf(at.a), at.a.effects, canReact(at.a)]).toEqual([['party', undefined], [], true]);
  });

  it('is worth more to the aboleth than one it only charms, but no more than that where it is swayed already', () => {
    const at = met('5.1', 'aboleth', HUMANOID);
    at.friend.dead = true;
    const enslave = useOf(at, 'Enslave')!;
    const worth = (): number => bestAim(at.battle, at.foe, enslave, temperOf(at.foe)).worth;
    const free = worth();
    at.a.home = 'foes';
    expect(worth()).toBeGreaterThan(0);
    expect(worth()).toBeLessThan(free);
  });

  it('is its own again as the aboleth dies', () => {
    const at = charmedBy('5.1', 'aboleth', 'Enslave');
    expect(at.a.effects.every(({ turns }) => turns === undefined)).toBe(true);
    die(at.battle, at.foe, rolls());
    expect([sidesOf(at.a), at.a.effects]).toEqual([['party', undefined], []]);
  });

  it('feeds it, by the older rules, though it fights for it', () => {
    const at = charmedBy('5.1', 'aboleth', 'Enslave');
    at.foe.hp -= 40;
    at.friend.dead = true;
    at.a.creature = { ...at.a.creature, saves: [0, 0, 0, 0, -20, 0] };
    const beats = takeLegendary(at.battle, at.foe, rolls());
    expect(beats.find((beat) => beat.is === 'hurt')).toMatchObject({ who: 'a', name: 'Psychic Drain' });
  });

  it('does as it will only within 60 feet of it, by the newer rules, though charmed beyond that', () => {
    const at = charmedBy('5.2.1', 'aboleth', 'Dominate Mind');
    expect([sidesOf(at.a), canReact(at.a)]).toEqual([['foes', 'party'], true]);
    const reach = reachFor(at.battle, at.a, 200, 0);
    at.a.creature = { ...at.a.creature, speed: { walk: 200 } };
    const beats = walk(at.battle, at.a, wayTo(reach, 19 * 20 + 7), 200, rolls());
    expect(beats.at(-1)).toEqual({ is: 'sway', who: 'a', by: 'foe', on: false });
    expect([sidesOf(at.a), under(at.a)]).toEqual([['party', undefined], ['charmed']]);
    at.a.at = 5 * 20 + 6;
    expect(takeSides(at.battle)).toEqual([{ is: 'sway', who: 'a', by: 'foe', on: true }]);
    expect(sidesOf(at.a)).toEqual(['foes', 'party']);
  });

  it('takes the side it fights for as its turn starts, wherever something put it', () => {
    const at = charmedBy('5.2.1', 'aboleth', 'Dominate Mind');
    at.a.at = 19 * 20 + 7;
    beginTurn(at.battle, at.a, rolls());
    expect(sidesOf(at.a)).toEqual(['party', undefined]);
  });

  it('goes no farther from it by itself than its will reaches', () => {
    const at = charmedBy('5.2.1', 'aboleth', 'Dominate Mind');
    at.foe.at = 2 * 20 + 2;
    at.a.at = 13 * 20 + 10;
    at.friend.at = 19 * 20 + 10;
    beginTurn(at.battle, at.a, rolls());
    for (let step = 0; step < 8 && takeStep(at.battle, at.a, rolls()); step++);
    expect([at.a.at, feetBetween(at.battle.ground.grid, at.a, at.foe)]).toEqual([15 * 20 + 10, 60]);
    expect(sidesOf(at.a)).toEqual(['foes', 'party']);
  });

  it('is left as it is once it has died, wherever its corpse lies', () => {
    const at = charmedBy('5.2.1', 'aboleth', 'Dominate Mind');
    at.a.dead = true;
    at.a.at = 19 * 20 + 7;
    expect(takeSides(at.battle)).toEqual([]);
  });

  it.each([
    ['5.1', 'aboleth', 'Enslave'],
    ['5.2.1', 'aboleth', 'Dominate Mind'],
    ['5.1', 'dryad', 'Fey Charm'],
    ['5.1', 'vampire', 'Charm'],
  ] as const)(
    'is free of what by %s holds it to the %s as either goes to another plane (%s)',
    (edition, monster, name) => {
      const banished: SaveAsked = { save: 'cha', sure: true, fail: { gone: true } };
      for (const goes of ['foe', 'a'] as const) {
        const at = charmedBy(edition, monster, name);
        askSaves(at.battle, at.friend, [at[goes]], banished, { name: 'banishment' }, rolls());
        expect([sidesOf(at.a), under(at.a)]).toEqual([['party', undefined], []]);
      }
    }
  );
});

describe('one a succubus has charmed, by the older rules', () => {
  it('fights for it for a day, and is freed as it charms another, and not to be charmed again', () => {
    const at = charmedBy('5.1', 'succubus-incubus', 'Charm');
    expect([sidesOf(at.a), at.a.effects[0].turns]).toEqual([['foes', 'party'], 14400]);
    doesTo(at, at.friend, 'Charm', TWENTY);
    expect(sidesOf(at.a)).toEqual(['foes', 'party']);
    at.friend.inured = [];
    doesTo(at, at.friend, 'Charm', ONE);
    expect([sidesOf(at.a), sidesOf(at.friend)]).toEqual([
      ['party', undefined],
      ['foes', 'party'],
    ]);
    expect(at.a.inured).toEqual([{ name: 'Charm', by: 'foe' }]);
  });

  it('has nobody to obey once the fiend is dead, charmed though it still is', () => {
    const at = charmedBy('5.1', 'succubus-incubus', 'Charm');
    die(at.battle, at.foe, rolls());
    expect([sidesOf(at.a), under(at.a), at.a.effects[0].sways]).toEqual([['party', undefined], ['charmed'], undefined]);
  });

  it('goes on doing its will where the fiend has gone to another plane', () => {
    const at = charmedBy('5.1', 'succubus-incubus', 'Charm');
    const banished: SaveAsked = { save: 'cha', sure: true, fail: { gone: true } };
    askSaves(at.battle, at.friend, [at.foe], banished, { name: 'banishment' }, rolls());
    beginTurn(at.battle, at.a, rolls());
    expect(sidesOf(at.a)).toEqual(['foes', 'party']);
  });

  it('is kissed by it where it would hardly shake it off, and else not', () => {
    const at = charmedBy('5.1', 'succubus-incubus', 'Charm');
    at.friend.dead = true;
    const kiss = useOf(at, 'Draining Kiss')!;
    const worth = () => bestAim(at.battle, at.foe, kiss, temperOf(at.foe));
    at.a.creature = { ...at.a.creature, saves: [0, 0, -20, 0, 20, 0] };
    expect(worth().worth).toBe(0);
    at.a.creature = { ...at.a.creature, saves: [0, 0, -20, 0, -20, 0] };
    expect(worth().aim).toEqual({ targets: ['a'] });
  });

  it('is kissed only by the one that charmed it', () => {
    const at = charmedBy('5.1', 'succubus-incubus', 'Charm');
    at.friend.dead = true;
    at.a.creature = { ...at.a.creature, saves: [0, 0, -20, 0, -20, 0] };
    at.a.effects[0].from = 'other';
    const kiss = useOf(at, 'Draining Kiss')!;
    expect(bestAim(at.battle, at.foe, kiss, temperOf(at.foe)).worth).toBe(0);
  });
});

describe('one that takes a dryad or a vampire for a friend, by the older rules', () => {
  it('fights for its own side, and saves again once for each harm done to it', () => {
    const at = charmedBy('5.1', 'dryad', 'Fey Charm');
    expect([sidesOf(at.a), under(at.a), at.a.effects[0].turns]).toEqual([['party', undefined], ['charmed'], 14400]);
    const saves = (beats: ReturnType<typeof does>) => beats.filter((beat) => beat.is === 'save').length;
    expect(saves(does(at, 'Club', HIT, [1, 4], ONE))).toBe(1);
    expect(saves(does(at, 'Club', [2, 20], ONE))).toBe(1);
    expect(saves(hurtBy(at, at.a, 'friend', TWENTY))).toBe(0);
    expect(saves(hurtBy(at, at.a, 'foe', ONE))).toBe(1);
    expect(under(at.a)).toEqual(['charmed']);
    does(at, 'Club', [2, 20], TWENTY);
    expect([under(at.a), at.a.inured]).toEqual([[], [{ name: 'Fey Charm', by: 'foe' }]]);
  });

  it('is one of one humanoid and three beasts at the most', () => {
    const at = charmedBy('5.1', 'dryad', 'Fey Charm');
    doesTo(at, at.friend, 'Fey Charm', ONE);
    expect(under(at.friend)).toEqual([]);
    at.friend.creature = { ...at.friend.creature, type: 'beast' };
    doesTo(at, at.friend, 'Fey Charm', ONE);
    expect([under(at.friend), under(at.a)]).toEqual([['charmed'], ['charmed']]);
  });

  it('is bitten by the vampire as one willing, which it may save against once', () => {
    const at = charmedBy('5.1', 'vampire', 'Charm');
    expect([under(at.a), sidesOf(at.a)]).toEqual([['charmed'], ['party', undefined]]);
    const beats = does(at, 'Bite', HIT, [1, 6], [1, 6], [1, 6], [1, 6], ONE);
    expect(beats.filter((beat) => beat.is === 'save')).toMatchObject([{ name: 'Charm', dc: 17, made: false }]);
    die(at.battle, at.foe, rolls());
    expect(under(at.a)).toEqual([]);
  });
});

describe('one a vampire has charmed with a spell, by the newer rules', () => {
  it('is for a day, whatever its bite deals, but not for another blow of it', () => {
    const at = met('5.2.1', 'vampire', HUMANOID, { friend: HUMANOID });
    const charm = useOf(at, 'Charm')!;
    expect(charm.cast?.spell.lasts).toBe(14400);
    does(at, 'Charm', ONE, ONE);
    expect([under(at.a), at.a.effects[0].turns]).toEqual([['charmed'], 14400]);
    does(at, 'Bite', ONE);
    expect([under(at.a), at.a.hp < 500]).toEqual([['charmed'], true]);
    hurtBy(at, at.a, 'foe');
    expect(under(at.a)).toEqual([]);
  });

  it('is not spared the bite of another of its side', () => {
    const at = met('5.2.1', 'vampire', HUMANOID, { friend: HUMANOID });
    does(at, 'Charm', ONE, ONE);
    at.friend.side = 'foes';
    hurt(at.battle, at.a, [{ type: 'piercing', amount: 1 }], { by: 'friend', name: 'Bite' }, rolls());
    expect(under(at.a)).toEqual([]);
  });
});

describe('one a lamia has touched', () => {
  it('is cursed for an hour, its Wisdom saves and its checks the worse for it, by the older rules', () => {
    const at = met('5.1', 'lamia', HUMANOID);
    does(at, 'Intoxicating Touch', HIT);
    expect(at.a.effects).toMatchObject([
      { ails: 'curse', turns: 600, boon: { savesBadly: ['wis'], checksBadly: true } },
    ]);
  });

  it('is charmed and poisoned as long as it is cursed, by the newer rules', () => {
    const at = met('5.2.1', 'lamia', HUMANOID);
    does(at, 'Corrupting Touch', [1, 8], [1, 8], [1, 8], ONE);
    expect([under(at.a), at.a.effects.find(({ ails }) => ails)?.turns]).toEqual([['charmed', 'poisoned'], 600]);
    dropEffects(at.a, ({ ails }) => ails === 'curse');
    expect(under(at.a)).toEqual([]);
  });
});

describe('how many one may have under a condition', () => {
  const FEW: ConditionGiven = { is: 'charmed', mostOf: { humanoid: 1, beast: 1 } };
  /** What a succubus, its own charm aside, brings somebody by a name. */
  const brings = ({ battle }: Met, target: Fighter, given: ConditionGiven, name = 'spell', by = 'foe') =>
    bring(battle, target, given, { name, by, save: { ability: 'wis', dc: 15 } });
  const start = (friend: CreatureType): Met => met('5.1', 'succubus-incubus', HUMANOID, { friend: { type: friend } });

  it('is counted for each kind by itself, of those alive, by what brought it and by whom', () => {
    const at = start('humanoid');
    brings(at, at.a, FEW);
    brings(at, at.friend, FEW);
    expect([under(at.a), under(at.friend)]).toEqual([['charmed'], []]);
    brings(at, at.friend, FEW, 'another');
    brings(at, at.friend, FEW, 'spell', 'a');
    expect(under(at.friend)).toEqual(['charmed', 'charmed']);
    const mixed = start('beast');
    brings(mixed, mixed.a, FEW);
    brings(mixed, mixed.friend, FEW);
    expect(under(mixed.friend)).toEqual(['charmed']);
    const rid = start('humanoid');
    brings(rid, rid.a, FEW);
    rid.a.dead = true;
    brings(rid, rid.friend, FEW);
    expect(under(rid.friend)).toEqual(['charmed']);
  });

  it('is none of a kind left out, and lets the same one be brought under it anew', () => {
    const at = start('ooze');
    brings(at, at.friend, FEW);
    expect(under(at.friend)).toEqual([]);
    brings(at, at.a, { ...FEW, until: 'minute' });
    at.a.effects[0].turns = 1;
    brings(at, at.a, { ...FEW, until: 'minute' });
    expect(at.a.effects).toMatchObject([{ turns: 10 }]);
  });

  it('is one at a time where only one may be, for what brought it alone', () => {
    const at = start('humanoid');
    brings(at, at.a, { is: 'charmed' }, 'another');
    brings(at, at.a, { is: 'charmed', oneAtATime: true });
    brings(at, at.friend, { is: 'charmed', oneAtATime: true });
    expect([at.a.effects.map(({ name }) => name), under(at.friend)]).toEqual([['another'], ['charmed']]);
  });

  it('sways one that is charmed by something else already, but none that is swayed or of its side', () => {
    const at = start('humanoid');
    brings(at, at.a, { is: 'charmed' }, 'another', 'friend');
    expect(brings(at, at.a, { is: 'charmed', sways: true })).toEqual([{ is: 'sway', who: 'a', by: 'foe', on: true }]);
    brings(at, at.a, { is: 'charmed', sways: true }, 'third', 'friend');
    expect(at.a.effects.map(({ name }) => name)).toEqual(['another', 'spell']);
    brings(at, at.friend, { is: 'charmed', sways: true }, 'spell', 'friend');
    expect(at.friend.effects).toEqual([]);
  });
});

it('is asked once alone to shake off a charm by a blow that asks a save of its own', () => {
  const at = charmedBy('5.1', 'vampire', 'Charm');
  const bite: AttackAction = {
    kind: 'attack',
    name: 'Bite',
    text: '',
    to: 'melee',
    bonus: 5,
    reach: 5,
    then: { save: 'str', dc: 11, fail: { conditions: [{ is: 'prone' }] } },
  };
  at.friend.side = 'foes';
  const beats = strike(at.battle, at.friend, bite, at.a, rolls(HIT, ONE, ONE));
  expect(beats.flatMap((beat) => (beat.is === 'save' ? [beat.name] : []))).toEqual(['Charm', 'Bite']);
});
