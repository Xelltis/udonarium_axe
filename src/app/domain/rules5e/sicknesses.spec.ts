import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { asideUsesOf, doAside, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { ANOINTS, EYEBRIGHT, toAnoint } from '@axe/domain/rules5e/eye-ointment';
import { HAND_ANOINT } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import { restLong, restShort } from '@axe/domain/rules5e/resting';
import { ROUNDS_A_DAY, ROUNDS_AN_HOUR } from '@axe/domain/rules5e/rounds';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { showingOf, type SicknessId, sicknessOf } from '@axe/domain/rules5e/sick-with';
import {
  ailMeanwhile,
  anoint,
  catchNear,
  expose,
  feverOn,
  infect,
  mayAnoint,
  mayCatch,
  recuperate,
  sickAtDawn,
  sickAtRest,
  sickenedBy,
  strain,
  strainedByFight,
} from '@axe/domain/rules5e/sicknesses';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { does, met } from '@axe/testing/rules5e-met';
import { describe, expect, it } from 'vitest';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

/** Two humanoids side by side and a rat by the first, with nobody’s turn on. */
function there(
  edition: RulesEdition,
  me: Partial<Creature> = {}
): { battle: Battle; me: Fighter; friend: Fighter; rat: Fighter } {
  const battle = battleOf(
    [
      ['me', dummy({ hp: 40, ...me }), 5, 5],
      ['friend', dummy({ hp: 40 }), 6, 5],
      ['rat', dummy({ id: 'rat', type: 'beast', hp: 40 }), 5, 6],
    ],
    { edition }
  );
  const [one, friend, rat] = ['me', 'friend', 'rat'].map((id) => fighterIn(battle, id));
  friend.side = one.side = 'party';
  rat.side = 'foes';
  battle.turn = '';
  return { battle, me: one, friend, rat };
}
const kinds = (beats: readonly Beat[]): string[] => beats.map(({ is }) => is);
/** Has somebody a sickness that shows already. */
function showing(battle: Battle, who: Fighter, id: SicknessId): void {
  infect(battle, who, id, rolls([1, 4]));
  const one = sicknessOf(who, id);
  if (one?.sick.due !== undefined) wearBetweenFights(battle, one.sick.due, rolls());
  for (const other of battle.fighters) other.inured = undefined;
}

describe('catching a sickness', () => {
  it.each(EDITIONS)('is spared a humanoid by its save, and nobody else is asked (%s)', (edition) => {
    const { battle, me, rat } = there(edition);

    expect(kinds(expose(battle, me, 'sewer-plague', undefined, rolls([11, 20])))).toEqual(['save']);
    expect(sicknessOf(me, 'sewer-plague')).toBeUndefined();
    expect(kinds(expose(battle, me, 'sewer-plague', undefined, rolls([10, 20], [2, 4])))).toEqual(['save', 'boon']);
    expect(sicknessOf(me, 'sewer-plague')).toBeDefined();
    expect(expose(battle, rat, 'sewer-plague', undefined, rolls([1, 20]))).toEqual([]);
    expect(expose(battle, me, 'sewer-plague', undefined, rolls([1, 20]))).toEqual([]);
  });

  it('is nothing to gnomes for the fever, nor to one proof against disease', () => {
    const { battle, friend } = there('5.1', { tags: ['gnome'] });
    const proof = there('5.1', { traits: [{ name: 'Divine Health', does: 'noDisease' } as never] });

    expect(mayCatch(fighterIn(battle, 'me'), 'cackle-fever')).toBe(false);
    expect(mayCatch(fighterIn(battle, 'me'), 'sewer-plague')).toBe(true);
    expect(mayCatch(friend, 'cackle-fever')).toBe(true);
    expect(mayCatch(proof.me, 'sewer-plague')).toBe(false);
  });

  it('comes of the rot to beasts too, and by water alone by the older book', () => {
    const { battle, me, friend, rat } = there('5.1');

    expect(mayCatch(rat, 'sight-rot')).toBe(true);
    infect(battle, me, 'sight-rot', rolls());
    const touch: Beat = { is: 'attack', who: 'friend', target: 'me', name: 'Unarmed Strike', hit: true } as never;
    expect(sickenedBy(battle, [touch], rolls([1, 20]))).toEqual([]);
    expect(sicknessOf(friend, 'sight-rot')).toBeUndefined();
  });

  it('comes of touching one with rotting eyes, or being touched by it, by the newer', () => {
    const { battle, me, friend } = there('5.2.1');
    infect(battle, me, 'sight-rot', rolls());
    const touch = { is: 'attack', who: 'me', target: 'friend', name: 'Unarmed Strike', hit: true } as Beat & object;

    expect(kinds(sickenedBy(battle, [touch], rolls([15, 20])))).toEqual(['save']);
    expect(sickenedBy(battle, [{ ...touch }], rolls([1, 20]))).toEqual([]);

    friend.inured = undefined;
    sickenedBy(battle, [{ ...touch }], rolls([14, 20]));
    expect(sicknessOf(friend, 'sight-rot')).toBeDefined();
  });

  it.each(EDITIONS)('comes of the teeth of a rat that carries it, and not of one that does not (%s)', (edition) => {
    const at = met(edition, 'rat');

    does(at, 'Bite', [19, 20], [1, 20]);
    expect(sicknessOf(at.a, 'sewer-plague')).toBeUndefined();
    at.foe.carries = 'sewer-plague';
    does(at, 'Bite', [19, 20], [11, 20]);
    expect(sicknessOf(at.a, 'sewer-plague')).toBeUndefined();
    does(at, 'Bite', [19, 20], [1, 20]);
    expect(sicknessOf(at.a, 'sewer-plague')).toBeDefined();
  });

  it.each([
    ['5.1', false],
    ['5.2.1', true],
  ] as const)(
    'comes of any wound of what carries it by the newer book, and of its teeth alone by the older (%s)',
    (edition, isCaught) => {
      const { battle, me, rat } = there(edition);
      rat.carries = 'sewer-plague';

      sickenedBy(
        battle,
        hurt(battle, me, [{ type: 'slashing', amount: 3 }], { name: 'Claw', by: 'rat' }, rolls()),
        rolls([1, 20])
      );
      expect(sicknessOf(me, 'sewer-plague') !== undefined).toBe(isCaught);
    }
  );
});

describe('Cackle Fever', () => {
  it('is strained by the newer book for as long alone as it tires one', () => {
    const { battle, me } = there('5.2.1');
    showing(battle, me, 'cackle-fever');

    expect(kinds(strain(battle, me, rolls([20, 20])))).toEqual(['save']);
    me.effects = me.effects.filter(({ condition }) => condition !== 'exhaustion');
    expect(sicknessOf(me, 'cackle-fever')).toBeDefined();
    expect(strain(battle, me, rolls([20, 20]))).toEqual([]);
  });

  it.each([
    ['5.1', 2 * ROUNDS_AN_HOUR],
    ['5.2.1', 2 * ROUNDS_A_DAY],
  ] as const)('shows only after a while, and tires one a level then (%s)', (edition, rounds) => {
    const { battle, me } = there(edition);
    infect(battle, me, 'cackle-fever', rolls([2, 4]));

    wearBetweenFights(battle, rounds - 1, rolls());
    expect([showingOf(me, 'cackle-fever'), exhaustionOf(me)]).toEqual([undefined, 0]);
    expect(kinds(wearBetweenFights(battle, 1, rolls()))).toContain('sickness');
    expect(exhaustionOf(me)).toBe(1);
  });

  it.each(EDITIONS)('keeps its exhaustion through a long rest (%s)', (edition) => {
    const { battle, me } = there(edition);
    showing(battle, me, 'cackle-fever');

    restLong(me, edition);
    expect(exhaustionOf(me)).toBe(1);
  });

  it('has one laugh at a fight, at harm and at a fright by the older book', () => {
    const { battle, me } = there('5.1');
    showing(battle, me, 'cackle-fever');

    const beats = strainedByFight(battle, me, rolls([12, 20], [7, 10]));
    expect(kinds(beats)).toEqual(['save', 'hurt', 'condition']);
    expect(me.hp).toBe(33);
    expect(me.effects.some(({ condition }) => condition === 'incapacitated')).toBe(true);
    expect(kinds(strain(battle, me, rolls([13, 20])))).toEqual(['save']);
    const fright: Beat = { is: 'condition', who: 'me', name: 'x', condition: 'frightened', on: true };
    expect(kinds(sickenedBy(battle, [fright], rolls([13, 20])))).toEqual(['save']);
  });

  it('has one laugh at harm that is not psychic alone, and at no fight, by the newer', () => {
    const { battle, me } = there('5.2.1');
    showing(battle, me, 'cackle-fever');
    const struck = (type: 'psychic' | 'fire'): Beat[] =>
      sickenedBy(battle, hurt(battle, me, [{ type, amount: 3 }], { name: 'x', by: 'rat' }, rolls()), rolls([15, 20]));

    const fright: Beat = { is: 'condition', who: 'me', name: 'x', condition: 'frightened', on: true };
    expect(strainedByFight(battle, me, rolls([1, 20]))).toEqual([]);
    expect(sickenedBy(battle, [fright], rolls([1, 20]))).toEqual([]);
    expect(struck('psychic')).toEqual([]);
    expect(kinds(struck('fire'))).toEqual(['save']);
  });

  it('is easier to fight off with every success by the older book, till it is gone', () => {
    const { battle, me } = there('5.1');
    showing(battle, me, 'cackle-fever');

    sickAtRest(battle, me, rolls([13, 20], [6, 6]));
    expect(sicknessOf(me, 'cackle-fever')?.sick.dc).toBe(7);
    sickAtRest(battle, me, rolls([6, 20]));
    expect(sicknessOf(me, 'cackle-fever')?.sick.dc).toBe(7);
    sickAtRest(battle, me, rolls([7, 20], [6, 6]));
    sickAtRest(battle, me, rolls([2, 20], [1, 6]));
    expect(sicknessOf(me, 'cackle-fever')).toBeUndefined();
    expect(exhaustionOf(me)).toBe(1);
  });

  it('drives one mad for good with the third failure by the older book', () => {
    const { battle, me } = there('5.1');
    showing(battle, me, 'cackle-fever');

    expect(kinds(sickAtRest(battle, me, rolls([1, 20])))).not.toContain('madness');
    expect(kinds(sickAtRest(battle, me, rolls([1, 20])))).not.toContain('madness');
    expect(sickAtRest(battle, me, rolls([1, 20], [40, 100]))).toContainEqual(
      expect.objectContaining({ is: 'madness', kind: 'indefinite', of: 'driven' })
    );
    expect(kinds(sickAtRest(battle, me, rolls([1, 20])))).not.toContain('madness');
  });

  it('is over with the third success by the newer, its exhaustion with it, and is not caught again', () => {
    const { battle, me } = there('5.2.1');
    showing(battle, me, 'cackle-fever');

    for (const face of [15, 14, 20, 15]) sickAtRest(battle, me, rolls([face, 20]));
    expect(sicknessOf(me, 'cackle-fever')).toBeUndefined();
    expect(exhaustionOf(me)).toBe(0);
    expect(mayCatch(me, 'cackle-fever')).toBe(false);
  });

  it('is caught near one who laughs by the older book, and near anybody who has it by the newer', () => {
    for (const edition of EDITIONS) {
      const { battle, me, friend } = there(edition);
      showing(battle, friend, 'cackle-fever');
      const isCaughtOf = (): boolean => catchNear(battle, me, rolls([9, 20], [1, 4])).length > 0;

      expect(isCaughtOf()).toBe(edition === '5.2.1');
      me.effects = [];
      strain(battle, friend, rolls([1, 20]));
      expect(isCaughtOf()).toBe(true);
    }
  });

  it('is caught by one that lies there with no hit points left', () => {
    const { battle, me, friend } = there('5.2.1');
    showing(battle, friend, 'cackle-fever');
    me.hp = 0;
    expect(kinds(beginTurn(battle, me, rolls([15, 20], [2, 20])))).toContain('save');
  });

  it('is not caught more than ten feet off, nor of the one a save was made against for a day', () => {
    const { battle, me, friend } = there('5.2.1');
    showing(battle, friend, 'cackle-fever');

    friend.at = 5 * 20 + 8;
    expect(catchNear(battle, me, rolls([1, 20]))).toEqual([]);
    friend.at = 5 * 20 + 7;
    battle.turn = 'me';
    expect(kinds(beginTurn(battle, me, rolls([10, 20])))).toContain('save');
    expect(catchNear(battle, me, rolls([1, 20]))).toEqual([]);
  });

  it('comes of one cheap potion in twenty where those may be tainted, by the newer book alone', () => {
    const drink = (edition: RulesEdition, face: number, isTainted = true): boolean => {
      const { battle, me } = there(edition);
      if (isTainted) battle.taints = true;
      const drunk: Beat = { is: 'use', who: 'me', name: 'potion-of-healing', as: 'bonus', targets: ['me'] };
      sickenedBy(battle, [drunk], rolls([face, 20]));
      return sicknessOf(me, 'cackle-fever') !== undefined;
    };

    expect([drink('5.2.1', 1), drink('5.2.1', 2), drink('5.2.1', 1, false), drink('5.1', 1)]).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it('lies on one that has had it a while as it does on one it comes to show on', () => {
    for (const edition of EDITIONS) {
      const { battle, me, friend } = there(edition);
      showing(battle, me, 'cackle-fever');
      friend.effects.push(...feverOn('friend', edition));

      expect(exhaustionOf(friend)).toBe(1);
      expect(showingOf(friend, 'cackle-fever')?.sick).toEqual(showingOf(me, 'cackle-fever')?.sick);
      const [mine, theirs] = [me, friend].map(({ effects }) =>
        effects.map(({ name, condition, until, while: lasts }) => ({ name, condition, until, lasts }))
      );
      expect(theirs).toEqual(mine);
    }
  });
});

describe('Sewer Plague', () => {
  it('has hit dice give half, and a long rest no hit points, by the older book', () => {
    const { battle, me } = there('5.1');
    showing(battle, me, 'sewer-plague');
    me.hp = 10;

    restShort(me, rolls([8, 8]));
    const mended = me.hp - 10;
    expect(mended).toBeGreaterThan(0);
    const well = there('5.1').me;
    well.hp = 10;
    restShort(well, rolls([8, 8]));
    expect(mended).toBeLessThan(well.hp - 10);
    const before = me.hp;
    restLong(me, '5.1');
    expect(me.hp).toBe(before);
  });

  it('is fought off after each long rest by the older book, and at each dawn by the newer', () => {
    for (const edition of EDITIONS) {
      const { battle, me } = there(edition);
      showing(battle, me, 'sewer-plague');
      const isOlder = edition === '5.1';
      const [fights, not] = isOlder ? [sickAtRest, sickAtDawn] : [sickAtDawn, sickAtRest];

      expect(not(battle, me, rolls([1, 20]))).toEqual([]);
      fights(battle, me, rolls([10, 20]));
      expect(exhaustionOf(me)).toBe(2);
      fights(battle, me, rolls([15, 20]));
      expect([exhaustionOf(me), sicknessOf(me, 'sewer-plague') !== undefined]).toEqual([1, true]);
      fights(battle, me, rolls([15, 20]));
      expect([exhaustionOf(me), sicknessOf(me, 'sewer-plague') !== undefined]).toEqual([0, false]);
    }
  });

  it('leaves a long rest no good at all by the newer book while it wears one out', () => {
    const { battle, me } = there('5.2.1');
    showing(battle, me, 'sewer-plague');
    me.hp = 10;

    restLong(me, '5.2.1');
    expect([me.hp, exhaustionOf(me)]).toEqual([10, 1]);
  });

  it('is fought off once for each dawn there is in the time that goes by', () => {
    const { battle, me } = there('5.2.1');
    showing(battle, me, 'sewer-plague');
    const after = (dawns: number): number => {
      ailMeanwhile(battle, { rounds: 10, dawns, isResting: false }, rolls([1, 20], [1, 20]));
      return exhaustionOf(me);
    };

    expect([after(0), after(2)]).toEqual([1, 3]);
  });
});

describe('resting against a contagion', () => {
  it('has one save for a day of advantage after three days of nothing but rest, by the newer book', () => {
    const { battle, me } = there('5.2.1');
    showing(battle, me, 'sewer-plague');

    expect(recuperate(battle, me, 2 * ROUNDS_A_DAY, true, rolls([20, 20]))).toEqual([]);
    expect(kinds(recuperate(battle, me, ROUNDS_A_DAY, true, rolls([17, 20])))).toEqual(['save', 'sickness']);
    sickAtDawn(battle, me, rolls([1, 20], [13, 20]));
    expect(exhaustionOf(me)).toBe(0);
  });

  it('is broken off by an hour of being about, by harm, and by a spell, and not by less', () => {
    const rested = (breaks: (battle: Battle, me: Fighter) => void): number => {
      const { battle, me } = there('5.2.1');
      showing(battle, me, 'sewer-plague');
      recuperate(battle, me, 2 * ROUNDS_A_DAY, true, rolls());
      breaks(battle, me);
      return recuperate(battle, me, ROUNDS_A_DAY, true, rolls([20, 20])).length;
    };

    expect(rested((battle, me) => recuperate(battle, me, ROUNDS_AN_HOUR - 1, false, rolls()))).toBe(2);
    expect(rested((battle, me) => recuperate(battle, me, ROUNDS_AN_HOUR, false, rolls()))).toBe(0);
    const singed = (battle: Battle, me: Fighter): Beat[] =>
      hurt(battle, me, [{ type: 'fire', amount: 1 }], { name: 'x' }, rolls());
    expect(rested((battle, me) => sickenedBy(battle, singed(battle, me), rolls()))).toBe(0);
    const cast = (spell: string, more: { uncast?: true } = {}): Beat => {
      return { is: 'use', who: 'me', name: spell, as: 'action', targets: [], spell, ...more };
    };
    expect(rested((battle) => sickenedBy(battle, [cast('mage-armor')], rolls()))).toBe(0);
    expect(rested((battle) => sickenedBy(battle, [cast('fire-bolt')], rolls()))).toBe(2);
    expect(rested((battle) => sickenedBy(battle, [cast('mage-armor', { uncast: true })], rolls()))).toBe(2);
  });

  it('does nothing by the older', () => {
    const { battle, me } = there('5.1');
    showing(battle, me, 'sewer-plague');

    expect(recuperate(battle, me, 9 * ROUNDS_A_DAY, true, rolls([20, 20]))).toEqual([]);
  });
});

describe('Sight Rot', () => {
  it('blinds one at once by the newer book, and little by little by the older', () => {
    const newer = there('5.2.1');
    infect(newer.battle, newer.me, 'sight-rot', rolls());
    expect(newer.me.effects.map(({ condition }) => condition)).toEqual(['blinded']);

    const { battle, me } = there('5.1');
    showing(battle, me, 'sight-rot');
    const seen = [];
    for (let night = 0; night < 5; night++) {
      const [{ boon, condition }] = me.effects;
      seen.push(condition ?? boon?.toHit);
      sickAtRest(battle, me, rolls());
    }
    expect(seen).toEqual([-1, -2, -3, -4, 'blinded']);
  });

  it('shows a day after it was caught by the older book, and tells on blows and on what one looks for then', () => {
    const { battle, me } = there('5.1');
    infect(battle, me, 'sight-rot', rolls());

    wearBetweenFights(battle, ROUNDS_A_DAY - 1, rolls());
    expect(me.effects[0].boon?.toHit).toBeUndefined();
    wearBetweenFights(battle, 1, rolls());
    expect(me.effects[0].boon).toMatchObject({ toHit: -1, checks: { perception: -1, investigation: -1 } });
  });

  it('gets no worse over a night with ointment, and is over with the third dose, by the older book', () => {
    const { battle, me, friend } = there('5.1');
    showing(battle, me, 'sight-rot');

    for (const doses of [1, 2]) {
      anoint(battle, friend, me, rolls());
      expect(mayAnoint(me)).toBe(false);
      sickAtRest(battle, me, rolls());
      expect([sicknessOf(me, 'sight-rot')?.sick.worse, sicknessOf(me, 'sight-rot')?.sick.doses]).toEqual([1, doses]);
    }
    anoint(battle, friend, me, rolls());
    expect(sicknessOf(me, 'sight-rot')).toBeUndefined();
  });

  it('is held off a day by a dose by the newer, and over with three days of that', () => {
    const { battle, me, friend } = there('5.2.1');
    infect(battle, me, 'sight-rot', rolls());

    for (let day = 0; day < 3; day++) {
      anoint(battle, friend, me, rolls([20, 20]));
      expect(me.effects.some(({ condition }) => condition === 'blinded')).toBe(false);
      wearBetweenFights(battle, ROUNDS_A_DAY - 1, rolls());
      expect(sicknessOf(me, 'sight-rot')).toBeDefined();
      wearBetweenFights(battle, 1, rolls());
      expect(me.effects.some(({ condition }) => condition === 'blinded')).toBe(day < 2);
    }
    expect(sicknessOf(me, 'sight-rot')).toBeUndefined();
  });

  it('is seen to by whoever knows herbs in an hour, with no fight on, for one by them that needs it', () => {
    const { battle, me, friend } = there('5.2.1', { id: 'druid' });
    const offered = (who: Fighter): boolean => asideUsesOf(battle, who).some(({ name }) => name === ANOINTS);

    expect(offered(me)).toBe(false);
    infect(battle, friend, 'sight-rot', rolls());
    expect([offered(me), offered(friend)]).toEqual([true, false]);
    expect(secondsAside(battle, me, HAND_ANOINT)).toBe(3600);
    const beats = doAside(battle, me, { key: HAND_ANOINT }, rolls([20, 20]));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'sickness', who: 'friend', stage: 'soothed' }));
    expect(offered(me)).toBe(false);
  });

  it('is seen to for a friend before whoever makes the ointment', () => {
    const { battle, me, friend } = there('5.2.1', { id: 'druid' });
    infect(battle, me, 'sight-rot', rolls());
    infect(battle, friend, 'sight-rot', rolls());

    expect(toAnoint(battle, me)).toBe(friend);
    friend.at = 0;
    expect(toAnoint(battle, me)).toBe(me);
  });

  it('takes a flower of eyebright to see to by the older book', () => {
    const { battle, me, friend } = there('5.1', { id: 'druid' });
    showing(battle, friend, 'sight-rot');
    const isOffered = (): boolean => asideUsesOf(battle, me).some(({ name }) => name === ANOINTS);

    expect(isOffered()).toBe(false);
    battle.goods = { [EYEBRIGHT]: 1 };
    expect(isOffered()).toBe(true);
    doAside(battle, me, { key: HAND_ANOINT }, rolls());
    expect([battle.goods, sicknessOf(friend, 'sight-rot')?.sick.doses]).toEqual([{}, 1]);
  });
});
