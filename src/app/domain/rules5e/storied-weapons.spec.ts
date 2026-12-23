import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { strike } from '@axe/domain/rules5e/blows';
import { gripOf } from '@axe/domain/rules5e/grips';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { blowOfItem } from '@axe/domain/rules5e/weapons';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const HIT = [15, 20] as const;

/** Somebody with some magic things, in the armour those are, and with a shield on their arm only where one is magic. */
const hero = (gear: string[], edition: RulesEdition, role: AdventurerRole = 'fighter'): Creature => {
  const { spells } = rulesShelf(edition);
  const shield = gear.some((id) => id.startsWith('shield'));
  const clothes = { shield, ...(gear.some((id) => id.endsWith('/plate')) ? { armour: 'plate' as const } : {}) };
  return withGear(adventurerOf(role, 9, edition, { spells, seed: 'storied', clothes }), gear, edition);
};

function fight(
  gear: string[],
  edition: RulesEdition,
  foe: Partial<Creature> = {},
  at = 6,
  role: AdventurerRole = 'fighter'
) {
  const battle: Battle = battleOf(
    [
      ['me', hero(gear, edition, role), 5, 5],
      ['foe', dummy({ hp: 300, ac: 5, ...foe }), at, 5],
      ['friend', dummy({ hp: 300 }), 4, 5],
    ],
    { edition }
  );
  const [me, other, friend] = ['me', 'foe', 'friend'].map((id) => fighterIn(battle, id));
  return { battle, me, foe: other, friend };
}

function does(battle: Battle, who: Fighter, key: string, targets: string[], ...dice: Parameters<typeof rolls>): Beat[] {
  battle.turn = who.id;
  who.spent = freshTurn();
  const beats = doByHand(battle, who, { key, targets }, rolls(...dice));
  if (!beats)
    throw new Error(
      `${key} cannot be done: ${handUsesOf(battle, who)
        .map((one) => one.key)
        .join(' ')}`
    );
  return beats;
}

const modeOfAttack = (beats: readonly Beat[]): string | undefined => {
  const attack = beats.find((beat) => beat.is === 'attack');
  return attack?.is === 'attack' ? attack.roll?.mode : undefined;
};

const isIn = (one: Fighter, name: RegExp): boolean => one.effects.some((effect) => name.test(effect.name));

describe.each(EDITIONS)('a weapon with a story to it, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';

  describe('a dancing sword', () => {
    const SWORD = 'dancing-sword/Longsword';
    const NAME = blowOfItem(SWORD);
    const tossed = (at = 6) => {
      const met = fight([SWORD], edition, {}, at);
      met.me.grip = [NAME];
      const key = handUsesOf(met.battle, met.me).find((one) => one.key.includes(':dance'))!.key;
      const beats = does(met.battle, met.me, key, ['foe'], HIT, [4, 8]);
      return { ...met, key, beats };
    };

    it('strikes by itself as it is tossed, as hard as in the hand, and leaves that empty', () => {
      const { battle, me, beats, foe } = tossed();
      const blow = me.creature.actions!.find((one) => one.kind === 'attack' && one.name === NAME)!;
      const attack = beats.find((beat) => beat.is === 'attack');
      expect(attack?.is === 'attack' && attack.roll?.bonus).toBe(blow.kind === 'attack' && blow.bonus);
      expect(foe.hp).toBeLessThan(300);
      expect([gripOf(battle, me), me.spent.action ?? false]).toEqual([[], false]);
    });

    it('comes back to the hand after its fourth blow', () => {
      const { battle, me } = tossed();
      expect(battle.standing[0].struck).toBe(1);
      const key = 'bonus/standing/dancing-sword/Longsword:dance';
      for (let nth = 0; nth < 2; nth++) does(battle, me, key, ['foe'], HIT, [4, 8]);
      expect(battle.standing).toHaveLength(1);
      const last = does(battle, me, key, ['foe'], HIT, [4, 8]);
      expect(battle.standing).toEqual([]);
      expect(last).toContainEqual({ is: 'comesToHand', who: 'me', name: NAME });
      expect(gripOf(battle, me)).toEqual([NAME]);
    });

    it('falls where it is as whoever tossed it goes too far from it', () => {
      const { battle, me } = tossed();
      me.at += 9;
      beginTurn(battle, me, rolls());
      expect(battle.standing).toEqual([]);
      expect(battle.dropped?.map(({ name }) => name)).toEqual([NAME]);
    });
  });

  describe('an oathbow', () => {
    const BOW = 'oathbow/Longbow';
    const NAME = blowOfItem(BOW);
    const shot = (battle: Battle, me: Fighter, targets: string[]) =>
      does(battle, me, `action/blow/${NAME}`, targets, HIT, HIT, [4, 8], [3, 6], [3, 6], [3, 6]);

    it('has its foe sworn as it is shot at, who is struck the better and the harder for it', () => {
      const { battle, me, foe } = fight([BOW], edition, {}, 10, 'ranger');
      me.grip = [NAME];
      const beats = shot(battle, me, ['foe']);
      expect(me.effects.find(({ boon }) => boon?.sworn)?.boon?.sworn).toEqual({ to: 'foe', blow: NAME });
      expect(modeOfAttack(beats)).toBe('advantage');
      expect(300 - foe.hp).toBeGreaterThanOrEqual(9 + 4);
    });

    it('has every other weapon strike the worse while that foe lives, and takes no other oath that day', () => {
      const { battle, me, foe } = fight([BOW], edition, {}, 10, 'ranger');
      me.grip = [NAME];
      shot(battle, me, ['foe']);
      const other = me.creature.actions!.find(
        (one) => one.kind === 'attack' && one.arm !== undefined && one.name !== NAME && one.to !== 'ranged'
      )!;
      me.grip = [other.name];
      foe.at = me.at + 1;
      const key = keyOf(battle, me, new RegExp(`^action/blow/${other.name}`));
      expect(modeOfAttack(does(battle, me, key, ['foe'], HIT, HIT))).toBe('disadvantage');
      foe.dead = true;
      foe.hp = 0;
      settleStanding(battle, rolls());
      expect([isIn(me, /oath/), me.used['oathbow/Longbow:oath']]).toEqual([false, 1]);
    });
  });

  describe('a berserker axe', () => {
    const AXE = 'berserker-axe/Greataxe';
    const CURSED = [AXE, `${AXE}:curse`];
    const club = 'action/blow/Club';

    it('makes its bearer hardier, by a hit point for each level', () => {
      expect(hero([AXE], edition).hp - hero([], edition).hp).toBe(9);
    });

    it('drives one who fails the save to go for whoever is nearest, till nobody is near', () => {
      const { battle, me, foe } = fight(CURSED, edition);
      me.creature.ac = 5;
      does(battle, foe, club, ['me'], HIT, [3, 4], [1, 20]);
      expect([me.side, isIn(me, /berserker-axe/)]).toEqual(['wild', true]);
      beginTurn(battle, me, rolls());
      const blows = handUsesOf(battle, me).filter(({ key, isReady }) => isReady && key.startsWith('action/blow/'));
      expect([...new Set(blows.map(({ name }) => name))]).toEqual([blowOfItem(AXE)]);
      foe.at = 60;
      fighterIn(battle, 'friend').at = 61;
      battle.fighters = [me];
      beginTurn(battle, me, rolls());
      expect([me.side, isIn(me, /berserker-axe/)]).toEqual(['party', false]);
    });

    it(isOlder ? 'does so for the harm of foes alone' : 'does so for the harm of anybody', () => {
      const { battle, me, friend } = fight(CURSED, edition);
      me.creature.ac = 5;
      strike(battle, friend, friend.creature.actions![0] as AttackAction, me, rolls(HIT, [3, 4], [1, 20]));
      expect(me.side).toBe(isOlder ? 'party' : 'wild');
    });
  });

  describe('a hammer of thunderbolts', () => {
    const HAMMER = 'hammer-of-thunderbolts/Maul';
    const NAME = blowOfItem(HAMMER);
    const GEAR = [HAMMER, 'belt-of-hill-giant-strength', 'gauntlets-of-ogre-power'];

    it('makes one with the belt of a giant on four points stronger than that', () => {
      const { battle, me } = fight(GEAR, edition);
      me.grip = [NAME];
      const plain = fight(GEAR.slice(1), edition).me;
      const strikes = (one: Fighter, with_: Battle): number => {
        const attack = does(with_, one, `action/blow/${NAME}`, ['foe'], [10, 20]).find((beat) => beat.is === 'attack');
        return attack?.is === 'attack' ? (attack.roll?.bonus ?? 0) : 0;
      };
      expect(plain.creature.scores[0]).toBe(21);
      expect(strikes(me, battle)).toBe(1 + 2 + 5 + 4);
    });

    it('slays a giant on a 20 that fails its save', () => {
      const { battle, me, foe } = fight(GEAR, edition, { type: 'giant' });
      me.grip = [NAME];
      does(battle, me, `action/blow/${NAME}`, ['foe'], [20, 20], [1, 6], [1, 6], [1, 6], [1, 6], [1, 20]);
      expect(foe.dead).toBe(true);
    });

    it('is hurled for a charge, stunning all about whom it hits', () => {
      const { battle, me, foe, friend } = fight(GEAR, edition, {}, 8);
      me.grip = [NAME];
      const key = `action/blow/Power of ${NAME}`;
      does(battle, me, key, ['foe'], HIT, [1, 6], [1, 6], [1, 20], [1, 20], [1, 20]);
      const stunned = [me, foe, friend].map((one) => one.effects.some(({ condition }) => condition === 'stunned'));
      expect(stunned).toEqual([isOlder, true, true]);
      expect(me.used[HAMMER]).toBe(1);
      expect(gripOf(battle, me)).toEqual(isOlder ? [] : [NAME]);
    });
  });

  it('a trident of fish command takes hold of beasts that swim alone', () => {
    const swimming = (swim?: number) => {
      const speed = { walk: 30, ...(swim ? { swim } : {}) };
      const { battle, me } = fight(['trident-of-fish-command/Trident'], edition, { type: 'beast', speed });
      return handUsesOf(battle, me).some(({ key }) => /dominate-beast/.test(key) && key.length > 0)
        ? doByHand(battle, me, { key: keyOf(battle, me, /dominate-beast/), targets: ['foe'] }, rolls([1, 20], [1, 20]))
        : null;
    };
    expect([swimming() === null, swimming(40) === null]).toEqual([true, false]);
  });

  it('a staff of withering adds to a hit, and leaves whoever fails its save the weaker for an hour', () => {
    const { battle, me, foe } = fight(['staff-of-withering'], edition);
    const blow = 'staff-of-withering, Quarterstaff';
    me.grip = [blow];
    does(battle, me, `action/blow/${blow}`, ['foe'], HIT, [1, 6]);
    const before = foe.hp;
    const key = keyOf(battle, me, /staff-of-withering\/|staff-of-withering$/);
    doByHand(battle, me, { key, targets: ['foe'] }, rolls([5, 10], [5, 10], [1, 20]));
    expect(before - foe.hp).toBe(10);
    const saves = (ability: 'str' | 'dex') => {
      const { beat } = rollSave(battle, foe, ability, 10, { name: 'x', by: 'me' }, rolls([10, 20], [10, 20]));
      return beat.is === 'save' ? beat.roll.mode : '';
    };
    expect([saves('str'), saves('dex'), me.used['staff-of-withering']]).toEqual(['disadvantage', 'plain', 1]);
  });
});

function keyOf(battle: Battle, me: Fighter, name: RegExp): string {
  battle.turn = me.id;
  const found = handUsesOf(battle, me).find(({ key }) => name.test(key));
  if (!found)
    throw new Error(
      `no ${name}: ${handUsesOf(battle, me)
        .map(({ key }) => key)
        .join(' ')}`
    );
  return found.key;
}

describe.each(EDITIONS)('armour and a shield with a curse on them, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';

  it('armour of vulnerability takes half of one kind of harm, and twice of the two others once cursed', () => {
    const { battle, me, foe } = fight(
      ['armour-of-vulnerability/slashing/plate', 'armour-of-vulnerability/slashing/plate:curse'],
      edition
    );
    expect([me.creature.resists, me.creature.vulnerable]).toEqual([
      expect.arrayContaining(['slashing']),
      ['bludgeoning', 'piercing'],
    ]);
    me.creature.ac = 5;
    const beats = does(battle, foe, 'action/blow/Club', ['me'], HIT, [3, 4]);
    expect(dealtTo(beats, 'me').bludgeoning % 2).toBe(0);
  });

  it('demon armour strikes with claws, and cows its wearer before demons', () => {
    const { battle, me } = fight(['demon-armour/plate', 'demon-armour/plate:curse'], edition, {
      type: 'fiend',
      tags: ['demon'],
    });
    me.grip = [];
    const beats = does(battle, me, 'action/blow/Unarmed Strike', ['foe'], HIT, HIT, [8, 8]);
    expect([modeOfAttack(beats), dealtTo(beats, 'foe').slashing > 8]).toEqual(['disadvantage', true]);
    const { beat } = rollSave(battle, me, 'wis', 10, { name: 'x', by: 'foe' }, rolls([10, 20], [10, 20]));
    expect(beat.is === 'save' && beat.roll.mode).toBe('disadvantage');
  });

  it('a shield of missile attraction draws shots at those about it onto its bearer, and takes half of them', () => {
    const SHIELD = 'shield-of-missile-attraction';
    const bow = (name: string, to: 'ranged' | 'either') => ({
      kind: 'attack' as const,
      name,
      text: '',
      to,
      weapon: true,
      reach: 5,
      range: [80, 320] as [number, number],
      bonus: 20,
      hit: { damage: [{ dice: '10', type: 'piercing' as const }] },
    });
    const { battle, me, foe, friend } = fight([SHIELD, `${SHIELD}:curse`], edition, {}, 12);
    foe.creature = { ...foe.creature, actions: [bow('Shortbow', 'ranged'), bow('Dagger', 'either')] };
    const [mine, theirs] = [me.hp, friend.hp];
    does(battle, foe, 'action/blow/Shortbow', ['friend'], HIT);
    expect([mine - me.hp, theirs - friend.hp]).toEqual([5, 0]);
    does(battle, foe, 'action/blow/Dagger', ['friend'], HIT);
    expect([mine - me.hp, theirs - friend.hp]).toEqual(isOlder ? [10, 0] : [5, 10]);
  });
});
