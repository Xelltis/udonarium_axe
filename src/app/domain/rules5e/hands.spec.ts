import type { Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { disarm, pickUpsOf } from '@axe/domain/rules5e/dropped-weapons';
import { UNARMED } from '@axe/domain/rules5e/grappling';
import { gripOf } from '@axe/domain/rules5e/grips';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import {
  handleable,
  handleOne,
  handlesLeft,
  hasBothHandsTo,
  letGoThrown,
  planToStrike,
} from '@axe/domain/rules5e/hands';
import { inflict } from '@axe/domain/rules5e/harm';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { handDoes } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { armedHero, type ArmedHow, blowOf, type Dueled, dueling } from '@axe/testing/rules5e-weapons';

const WARRIOR = [
  { of: 'longsword', count: 1 },
  { of: 'dagger', count: 3 },
  { of: 'longbow', count: 1 },
  { of: 'greatsword', count: 1 },
] as const;

/** A fighter of the fifth level, who strikes twice, with a longsword, three daggers, a longbow and a greatsword. */
const warring = (edition: RulesEdition, cells = 1, how: ArmedHow = {}): Dueled =>
  dueling(armedHero('fighter', edition, WARRIOR, { level: 5, ...how }), edition, cells);

/** What a fighter does with its hands to strike a blow, as `away`, `falls`, `draws` and what that costs. */
function plan({ battle, me }: Dueled, name: string, isFar?: boolean) {
  const own = planToStrike(battle, me, blowOf(me.creature, name), isFar);
  return own && [own.away, own.falls, own.draws, own.costs];
}

const stowed = (beats: readonly Beat[]): string[] =>
  beats.flatMap((one) => (one.is === 'stow' ? [`${one.draws ? 'draws' : 'stows'} ${one.name}`] : []));

/** Whom somebody holds by hand, so that one of its hands is not free. */
function seize({ battle, me, foe }: Dueled): void {
  inflict(
    battle,
    me,
    foe,
    { conditions: [{ is: 'grappled', escape: 15 }] },
    { name: 'Grapple', by: 'me' },
    {},
    rolls()
  );
}

describe('taking a weapon in hand', () => {
  it('takes nothing of one who holds it already', () => {
    expect(plan(warring('5.1'), 'Longsword')).toEqual([[], [], [], 0]);
  });

  it('is done with one hand while the other holds something, but with both for what takes both', () => {
    expect(plan(warring('5.1'), 'Dagger')).toEqual([[], [], ['Dagger'], 1]);
    expect(plan(warring('5.2.1'), 'Greatsword')).toEqual([['Longsword'], [], ['Greatsword'], 2]);
  });

  it('is done once a turn by the older rules, what is in the way let fall', () => {
    const at = warring('5.1');
    expect(plan(at, 'Greatsword')).toEqual([[], ['Longsword'], ['Greatsword'], 1]);
    at.me.spent.handled = true;
    expect([plan(at, 'Greatsword'), plan(at, 'Longsword')]).toEqual([null, [[], [], [], 0]]);
  });

  it('is done with each attack besides by the newer, but not for a bonus action', () => {
    const at = warring('5.2.1');
    const { battle, me } = at;
    expect([handlesLeft(battle, me), handlesLeft(battle, me, { isAttack: true })]).toEqual([1, 2]);
    me.spent.action = true;
    expect(plan(at, 'Greatsword')).toBeNull();
    me.spent.pending = [{ times: 1, of: ['Greatsword'] }];
    expect(plan(at, 'Greatsword')).toEqual([['Longsword'], [], ['Greatsword'], 2]);
    me.spent.handled = true;
    expect(plan(at, 'Greatsword')).toBeNull();
    me.spent.swings = 1;
    expect(plan(at, 'Greatsword')).toEqual([['Longsword'], [], ['Greatsword'], 2]);
    me.spent.swapped = 1;
    expect(plan(at, 'Greatsword')).toBeNull();
  });

  it('is never done in the turn of somebody else', () => {
    const at = warring('5.2.1');
    at.battle.turn = 'foe';
    expect([plan(at, 'Dagger'), plan(at, 'Longsword')]).toEqual([null, [[], [], [], 0]]);
  });

  it('comes with throwing it by the newer rules, and takes a hand of the turn by the older', () => {
    const [newer, older] = [warring('5.2.1', 3), warring('5.1', 3)];
    for (const { me } of [newer, older]) me.spent.handled = true;
    expect(plan(newer, 'Dagger', true)).toEqual([[], [], ['Dagger'], 0]);
    expect(plan(older, 'Dagger', true)).toBeNull();
  });

  it('asks for a hand that is neither behind a shield nor on somebody', () => {
    const shielded = warring('5.2.1', 1, { shield: true });
    expect(plan(shielded, 'Greatsword')).toBeNull();
    expect(plan(shielded, 'Dagger')).toEqual([['Longsword'], [], ['Dagger'], 2]);
    const holding = warring('5.2.1');
    seize(holding);
    expect([plan(holding, 'Greatsword'), plan(holding, 'Longsword')]).toEqual([null, [[], [], [], 0]]);
    expect(plan(holding, 'Dagger')).toEqual([['Longsword'], [], ['Dagger'], 2]);
  });

  it('asks nothing of a creature out of a book', () => {
    const { battle, me } = dueling(dummy(), '5.1');
    expect(planToStrike(battle, me, blowOf(me.creature, 'Club'))).toMatchObject({ draws: [], costs: 0 });
  });
});

describe('a weapon that flies back to the hand', () => {
  /** A fighter who strikes with a dagger that comes back, and what its hands do as it throws that. */
  function throwing(edition: RulesEdition, returns: boolean) {
    const at = warring(edition, 3);
    const blow = { ...blowOf(at.me.creature, 'Dagger'), ...(returns ? { returns: true as const } : {}) };
    at.me.grip = ['Dagger'];
    const thrown = { is: 'attack', who: 'me', target: 'foe', far: true } as Beat;
    letGoThrown(at.battle, at.me, blow, [thrown], at.foe.at);
    return [at.me.grip, (at.battle.dropped ?? []).map(({ name }) => name)];
  }

  it('is in it still once it was thrown, as no other is', () => {
    expect([throwing('5.2.1', true), throwing('5.2.1', false)]).toEqual([
      [['Dagger'], []],
      [[], ['Dagger']],
    ]);
  });

  it('is drawn as it is thrown by the newer rules, whatever it was before magic made it one to throw', () => {
    const at = warring('5.2.1', 3);
    at.me.spent.handled = true;
    at.me.grip = [];
    const sword = blowOf(at.me.creature, 'Longsword');
    const drawn = (blow: AttackAction) => planToStrike(at.battle, at.me, blow, true, false)?.costs;
    expect([drawn({ ...sword, returns: true }), drawn(sword)]).toEqual([0, undefined]);
  });
});

describe('striking with what is not in hand', () => {
  it('puts away what is in the way and takes the other in hand, once for both blows', () => {
    const { battle, me } = warring('5.2.1');
    const first = handDoes(battle, me, 'Greatsword', { targets: ['foe'] });
    expect(stowed(first)).toEqual(['stows Longsword', 'draws Greatsword']);
    expect(gripOf(battle, me)).toEqual(['Greatsword']);
    expect(stowed(handDoes(battle, me, 'Greatsword', { targets: ['foe'] }))).toEqual([]);
    expect(me.spent).toMatchObject({ swings: 2, swapped: 1, handled: true });
  });

  it('lets fall what is in the way by the older rules, to be picked up again', () => {
    const { battle, me } = warring('5.1');
    const beats = handDoes(battle, me, 'Greatsword', { targets: ['foe'] });
    expect(beats).toEqual(expect.arrayContaining([{ is: 'disarmed', who: 'me', name: 'Longsword', at: me.at }]));
    expect(battle.dropped).toEqual([{ who: 'me', name: 'Longsword', at: me.at }]);
    expect(gripOf(battle, me)).toEqual(['Greatsword']);
  });

  it('leaves what it throws lying where it came down, for the next of the kind to be drawn', () => {
    const { battle, me, foe } = warring('5.2.1', 3);
    handDoes(battle, me, 'Dagger', { targets: ['foe'] });
    expect(battle.dropped).toEqual([{ who: 'me', name: 'Dagger', at: foe.at }]);
    expect(gripOf(battle, me)).toEqual(['Longsword']);
    handDoes(battle, me, 'Dagger', { targets: ['foe'] });
    expect(battle.dropped).toHaveLength(2);
    me.spent = freshTurn();
    handDoes(battle, me, 'Dagger', { targets: ['foe'] });
    expect(
      handUsesOf(battle, me).filter(({ name, sort, isReady }) => isReady && sort === 'blow' && name === 'Dagger')
    ).toEqual([]);
  });

  it('has both hands to a weapon where no other nor anybody is in them', () => {
    const at = warring('5.2.1');
    expect(hasBothHandsTo(at.battle, at.me)).toBe(true);
    at.me.grip = ['Longsword', 'Dagger'];
    expect(hasBothHandsTo(at.battle, at.me)).toBe(false);
    at.me.grip = ['Longsword'];
    seize(at);
    expect(hasBothHandsTo(at.battle, at.me)).toBe(false);
  });
});

describe('two light weapons', () => {
  const DAGGERS = [{ of: 'dagger', count: 2 }] as const;

  it('are one in each hand, the second drawn for the blow of the other', () => {
    const { battle, me } = dueling(armedHero('bard', '5.1', DAGGERS), '5.1');
    expect(gripOf(battle, me)).toEqual(['Dagger']);
    handDoes(battle, me, 'Dagger', { targets: ['foe'] });
    expect(stowed(handDoes(battle, me, 'Off-Hand Dagger', { targets: ['foe'] }))).toEqual(['draws Dagger']);
    expect(gripOf(battle, me)).toEqual(['Dagger', 'Dagger']);
  });

  it('are thrown one after the other, and none is left for a blow with the hand that has thrown the last', () => {
    const { battle, me } = dueling(armedHero('bard', '5.1', DAGGERS), '5.1', 3);
    me.ready = ['Dagger', 'Dagger'];
    handDoes(battle, me, 'Dagger', { targets: ['foe'] });
    handDoes(battle, me, 'Off-Hand Dagger', { targets: ['foe'] });
    expect(gripOf(battle, me)).toEqual([]);
    const one = dueling(armedHero('bard', '5.1', [DAGGERS[0], { of: 'sickle', count: 1 }]), '5.1');
    one.battle.dropped = [{ who: 'me', name: 'Dagger', at: 0 }];
    one.me.spent = { ...freshTurn(), action: true, light: true, lightWith: 'Dagger' };
    expect(planToStrike(one.battle, one.me, blowOf(one.me.creature, 'Off-Hand Dagger'))).toBeNull();
    expect(planToStrike(one.battle, one.me, blowOf(one.me.creature, 'Off-Hand Sickle'))).not.toBeNull();
  });
});

describe('the hands on their own', () => {
  it('may take in hand what there is room for, and put away what is in them, once', () => {
    const { battle, me } = warring('5.2.1');
    expect(handleable(battle, me)).toEqual({ draws: ['Dagger', 'Longbow', 'Greatsword'], away: ['Longsword'] });
    expect(stowed(handleOne(battle, me, 'Dagger', true))).toEqual(['draws Dagger']);
    expect(gripOf(battle, me)).toEqual(['Dagger', 'Longsword']);
    expect(handleable(battle, me)).toEqual({ draws: [], away: [] });
    expect(handleOne(battle, me, 'Dagger', false)).toEqual([]);
  });

  it('may only be put away with none free to take another in hand', () => {
    const { battle, me } = warring('5.2.1');
    me.grip = ['Dagger', 'Longsword'];
    expect(handleable(battle, me)).toEqual({ draws: [], away: ['Dagger', 'Longsword'] });
  });

  it('are offered so in the turn of its own', () => {
    const { battle, me } = warring('5.1');
    const keys = handUsesOf(battle, me).flatMap(({ sort, name }) =>
      sort === 'draw' || sort === 'stow' ? [`${sort} ${name}`] : []
    );
    expect(keys).toEqual(['draw Dagger', 'draw Longbow', 'draw Greatsword', 'stow Longsword']);
    const beats = handDoes(battle, me, 'Longsword', {}, rolls(), ({ sort }) => sort === 'stow');
    expect(beats).toEqual([{ is: 'stow', who: 'me', name: 'Longsword' }]);
    expect(gripOf(battle, me)).toEqual([]);
  });

  it('may hold a magic thing, which a spell of its is cast with in hand', () => {
    const wand = 'wand-of-magic-missiles';
    const hero = withGear(armedHero('fighter', '5.2.1', WARRIOR.slice(0, 2)), [wand]);
    const { battle, me } = dueling(hero, '5.2.1');
    expect(handleable(battle, me).draws).toEqual(['Dagger', wand]);
    handleOne(battle, me, wand, true);
    expect(gripOf(battle, me)).toEqual([wand, 'Longsword']);
  });
});

describe('a weapon that sticks to what it struck', () => {
  it('is out of the hand it was in, and nothing else is in that yet', () => {
    const sticky: Partial<Creature> = { traits: [{ name: 'Adhesive', text: '', atTouch: 'only' }] };
    for (const [first, blow] of [
      ['Longsword', 'Longsword'],
      ['Dagger', 'Off-Hand Dagger'],
    ]) {
      const at = dueling(armedHero('fighter', '5.1', WARRIOR.slice(0, 2)), '5.1', 1, sticky);
      const { battle, me } = at;
      me.ready = first === 'Dagger' ? ['Dagger', 'Dagger'] : ['Longsword'];
      if (first === 'Dagger') me.spent = { ...freshTurn(), action: true, light: true, lightWith: 'Dagger' };
      handDoes(battle, me, blow, { targets: ['foe'] });
      expect(battle.dropped).toMatchObject([{ who: 'me', name: first, on: 'foe' }]);
      expect(gripOf(battle, me)).toEqual(first === 'Dagger' ? ['Dagger'] : []);
    }
  });
});

describe('a weapon pulled out of a hand', () => {
  it('leaves that hand empty, another of its kind being still about the one who held it', () => {
    const { battle, me } = warring('5.2.1');
    me.grip = ['Dagger', 'Longsword'];
    disarm(battle, me, me, 10, 60, { at: me.at, item: 'Dagger' });
    expect(gripOf(battle, me)).toEqual(['Longsword']);
  });

  it('is picked up again with a hand free alone', () => {
    const { battle, me } = warring('5.2.1');
    battle.dropped = [{ who: 'me', name: 'Dagger', at: me.at }];
    me.grip = ['Longsword'];
    expect(pickUpsOf(battle, me)).toHaveLength(1);
    me.grip = ['Dagger', 'Longsword'];
    expect(pickUpsOf(battle, me)).toEqual([]);
  });
});

describe('the bare hands of one with something in both', () => {
  it('strike all the same, which takes no hand', () => {
    const battle = battleOf(
      [
        ['me', armedHero('fighter', '5.2.1', WARRIOR), 5, 5],
        ['foe', dummy({ hp: 500 }), 6, 5],
      ],
      { edition: '5.2.1' }
    );
    const me = fighterIn(battle, 'me');
    me.grip = ['Greatsword'];
    expect(handUsesOf(battle, me).some(({ name, isReady }) => name === UNARMED && isReady)).toBe(true);
  });
});
