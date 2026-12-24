import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { UNARMED } from '@axe/domain/rules5e/grappling';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { actionNamed, perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const UNARMED_ACTS = ['Grapple', 'Shove (Push)', 'Shove (Prone)'];

interface Met {
  readonly edition: RulesEdition;
  readonly foe: Creature;
  readonly col: number;
  readonly change: (battle: Battle) => void;
}

/** One of the party and a foe so many cells east of it, a friend standing far off, anew each time. */
const meeting =
  (me: Creature, { edition = '5.2.1', foe = dummy({ hp: 90 }), col = 6, change }: Partial<Met> = {}) =>
  (): Battle => {
    const battle = battleOf(
      [
        ['me', me, 5, 5],
        ['friend', dummy({ hp: 90 }), 5, 6],
        ['foe', foe, col, 5],
      ],
      { edition }
    );
    battle.turn = 'foe';
    change?.(battle);
    return battle;
  };
const strikes =
  (who: string, target: string) =>
  (battle: Battle, draw: Draw): Beat[] => {
    const one = fighterIn(battle, who);
    return perform(battle, one, { as: 'action', action: actionNamed(one, 'Club')! }, { targets: [target] }, draw);
  };
const casts =
  (who: string, spell: string, ...targets: string[]) =>
  (battle: Battle, draw: Draw): Beat[] => {
    const one = fighterIn(battle, who);
    const use = usesOf(battle, one, 'action').find(({ cast }) => cast?.spell.id === spell)!;
    return perform(battle, one, use, { targets }, draw);
  };
/** A walk of the foe west to east, away from whoever stands west of it. */
const leaves = (battle: Battle, draw: Draw): Beat[] => {
  const foe = fighterIn(battle, 'foe');
  return walk(battle, foe, [foe.at, foe.at + 1, foe.at + 2], 30, draw);
};
const reactionsOf = (beats: readonly Beat[], who: string) =>
  beats.flatMap((beat) => (beat.is === 'use' && beat.as === 'reaction' && beat.who === who ? [beat.name] : []));
const HIT = [15, 20] as const;
const TWENTY = [20, 20] as const;

describe('answering harm with a spell cast as one is hurt', () => {
  const rebuker = casterOf({ 'hellish-rebuke': 1 }, { hp: 60 });

  it.each(EDITIONS)(
    'is asked with every slot there is for it by %s, and costs that slot and the reaction',
    (edition) => {
      const make = meeting(rebuker, { edition });
      const { asked, done, battle } = askedThrough(make, strikes('foe', 'me'), rolls(HIT, [4, 6]), [
        'hellish-rebuke@Spellcasting/2',
      ]);
      expect(asked).toHaveLength(1);
      expect(asked[0].about).toEqual({ is: 'harmed', who: 'foe', at: 'me', name: 'Club', total: 6 });
      expect(asked[0].options.slice(0, 2)).toEqual([
        { id: 'hellish-rebuke@Spellcasting/1', name: 'hellish-rebuke', reaction: true, slot: 1 },
        { id: 'hellish-rebuke@Spellcasting/2', name: 'hellish-rebuke', reaction: true, slot: 2 },
      ]);
      expect(done).toContainEqual(expect.objectContaining({ is: 'hurt', who: 'foe', name: 'hellish-rebuke' }));
      expect(fighterIn(battle, 'me')).toMatchObject({ reacted: true, used: { 'slot:2': 1 } });
    }
  );

  it('is cast out of the lowest slot by one left to itself, and at no friend, nor at one it does no harm', () => {
    const own = meeting(rebuker)();
    const beats = strikes('foe', 'me')(own, rolls(HIT));
    expect(reactionsOf(beats, 'me')).toEqual(['Hellish Rebuke']);
    expect(fighterIn(own, 'me').used).toEqual({ 'slot:1': 1 });
    expect(reactionsOf(strikes('friend', 'me')(meeting(rebuker)(), rolls(HIT)), 'me')).toEqual([]);
    const proof = meeting(rebuker, { foe: dummy({ hp: 90, immune: ['fire'] }) })();
    expect(reactionsOf(strikes('foe', 'me')(proof, rolls(HIT)), 'me')).toEqual([]);
  });

  it('is asked once about all the harm of one doing, and not without a reaction, sight or 60 feet', () => {
    const foe = casterOf({ 'magic-missile': 1 }, { hp: 90 });
    const missiles = casts('foe', 'magic-missile', 'me');
    const all = askedThrough(meeting(rebuker, { foe }), missiles, rolls([1, 4], [1, 4], [1, 4]));
    expect(all.asked.map(({ about }) => about.total)).toEqual([6]);
    const spent = (battle: Battle): void => void (fighterIn(battle, 'me').reacted = true);
    expect(askedThrough(meeting(rebuker, { foe, change: spent }), missiles, rolls()).asked).toEqual([]);
    const blind = (battle: Battle): void =>
      void fighterIn(battle, 'me').effects.push({ name: 'x', from: 'x', condition: 'blinded' });
    expect(askedThrough(meeting(rebuker, { foe, change: blind }), missiles, rolls()).asked).toEqual([]);
    expect(askedThrough(meeting(rebuker, { foe, col: 18 }), missiles, rolls()).asked).toEqual([]);
  });

  it('is told all that the several blows of one spell came to', () => {
    const rays = casts('foe', 'scorching-ray', 'me');
    const make = meeting(rebuker, { foe: casterOf({ 'scorching-ray': 2 }, { hp: 90 }) });
    const { asked, done } = askedThrough(make, rays, () => 0.75);
    const hurts = done.flatMap((beat) => (beat.is === 'hurt' && beat.who === 'me' ? [beat.amount] : []));
    expect(hurts.length).toBeGreaterThan(1);
    expect(asked.map(({ about }) => about.total)).toEqual([hurts.reduce((sum, one) => sum + one, 0)]);
  });

  it('is asked about once for a blow struck as it flees at the start of its turn', () => {
    const scared = (battle: Battle): void => {
      battle.turn = 'friend';
      fighterIn(battle, 'me').effects.push({ name: 'fear', from: 'foe', condition: 'frightened', flees: true });
    };
    const begins = (battle: Battle, draw: Draw): Beat[] => beginTurn(battle, fighterIn(battle, 'me'), draw);
    const { asked, done } = askedThrough(meeting(rebuker, { change: scared }), begins, rolls(HIT));
    expect(reactionsOf(done, 'foe')).toEqual(['Club']);
    expect(asked.filter(({ about }) => about.is === 'harmed')).toHaveLength(1);
  });

  it('may be countered', () => {
    const foe = casterOf({ counterspell: 3 }, { hp: 90 });
    const { done } = askedThrough(meeting(rebuker, { foe }), strikes('foe', 'me'), rolls(HIT, [4, 6], [1, 20]), [
      'hellish-rebuke@Spellcasting/2',
    ]);
    expect(reactionsOf(done, 'foe')).toEqual(['Counterspell']);
    expect(done).not.toContainEqual(expect.objectContaining({ is: 'hurt', name: 'hellish-rebuke' }));
  });
});

describe('the retaliation of a barbarian', () => {
  const at = { '5.1': 14, '5.2.1': 10 } as const;

  it.each(EDITIONS)('strikes back from near by %s, at one within 5 feet alone', (edition) => {
    const me = adventurerOf('barbarian', at[edition], edition);
    const its = (battle: Battle): void => void (battle.turn = 'foe');
    const met = meeting(me, { edition, change: its });
    const { asked, done } = askedThrough(met, strikes('foe', 'me'), rolls(TWENTY), ['Greataxe']);
    const harmed = asked.find(({ about }) => about.is === 'harmed')!;
    const bare = [UNARMED, ...(edition === '5.1' ? [] : UNARMED_ACTS)];
    expect(harmed.options.map(({ id }) => id)).toEqual(['Greataxe', ...bare]);
    expect(done).toContainEqual(expect.objectContaining({ is: 'attack', who: 'me', target: 'foe', name: 'Greataxe' }));
    const far = { ...(dummy().actions![0] as object), reach: 10 } as never;
    const long = meeting(me, { edition, foe: dummy({ hp: 90, actions: [far] }), col: 7 });
    expect(askedThrough(long, strikes('foe', 'me'), rolls(TWENTY)).asked).toEqual([]);
  });

  it('is asked about once for a blow struck as it walks off, and takes a reaction still to be had', () => {
    const me = adventurerOf('barbarian', 10, '5.2.1');
    const walksOff = (battle: Battle, draw: Draw): Beat[] => {
      const self = fighterIn(battle, 'me');
      const west = [self.at, self.at - 1, self.at - 2];
      return walk(battle, self, west, 30, draw);
    };
    const mine = (battle: Battle): void => void (battle.turn = 'me');
    const { asked } = askedThrough(meeting(me, { change: mine }), walksOff, rolls(HIT));
    expect(asked.filter(({ about }) => about.is === 'harmed')).toHaveLength(1);
    const spent = (battle: Battle): void => void (fighterIn(battle, 'me').reacted = true);
    const again = askedThrough(meeting(me, { change: spent }), strikes('foe', 'me'), rolls(TWENTY));
    expect(again.asked.filter(({ about }) => about.is === 'harmed')).toEqual([]);
  });

  it('is not there a level before', () => {
    const me = adventurerOf('barbarian', 9, '5.2.1');
    expect(askedThrough(meeting(me), strikes('foe', 'me'), rolls(TWENTY)).asked).toEqual([]);
  });
});

describe('an attack at one who leaves', () => {
  it.each(EDITIONS)('is asked about by %s, as one of the unarmed strikes too where those are any', (edition) => {
    const { asked, done } = askedThrough(meeting(dummy(), { edition }), leaves, rolls(HIT), ['Club']);
    expect(asked[0].about).toEqual({ is: 'leaves', who: 'foe' });
    expect(asked[0].options.map(({ id }) => id)).toEqual(['Club', UNARMED, ...(edition === '5.1' ? [] : UNARMED_ACTS)]);
    expect(reactionsOf(done, 'me')).toEqual(['Club']);
  });

  it('may be let by, and is the blow for one left to itself', () => {
    const { done, battle } = askedThrough(meeting(dummy()), leaves, rolls());
    expect(done).toEqual([expect.objectContaining({ is: 'walk', who: 'foe' })]);
    expect(fighterIn(battle, 'me').reacted).toBeUndefined();
    const own = meeting(dummy())();
    expect(reactionsOf(leaves(own, rolls(HIT)), 'me')).toEqual(['Club']);
  });

  it('may take hold of whoever leaves instead, who then goes no farther', () => {
    const { battle, done } = askedThrough(meeting(dummy()), leaves, rolls([1, 20]), ['Grapple']);
    const foe = fighterIn(battle, 'foe');
    expect(foe.effects).toContainEqual(expect.objectContaining({ condition: 'grappled', from: 'me' }));
    expect(foe.at).toBe(5 * 20 + 6);
    expect(done.filter(({ is }) => is === 'walk')).toEqual([]);
  });

  it('may shove whoever leaves instead, whose walk ends where that puts them', () => {
    const { battle, done } = askedThrough(meeting(dummy()), leaves, rolls([1, 20]), ['Shove (Push)']);
    expect(fighterIn(battle, 'foe').at).toBe(5 * 20 + 7);
    expect(done.filter((beat) => beat.is === 'walk' && beat.who === 'foe' && beat.how === 'walk')).toEqual([]);
  });
});

describe('reactions to being struck and to spells', () => {
  const shielded = casterOf({ shield: 1 }, { hp: 60 });

  it('asks about a shield though the attack hits all the same, as it stays up', () => {
    const { asked, done, battle } = askedThrough(meeting(shielded), strikes('foe', 'me'), rolls(TWENTY), [
      'shield@Spellcasting/1',
    ]);
    expect(asked[0]).toMatchObject({ who: 'me', about: { is: 'hit', who: 'foe', at: 'me', name: 'Club' } });
    expect(done).toContainEqual(expect.objectContaining({ is: 'hurt', who: 'me' }));
    expect(fighterIn(battle, 'me').used['slot:1']).toBe(1);
    const own = meeting(shielded)();
    expect(reactionsOf(strikes('foe', 'me')(own, rolls(TWENTY)), 'me')).toEqual([]);
  });

  it('asks about a shield against darts that never miss', () => {
    const foe = casterOf({ 'magic-missile': 1 });
    const { asked, done } = askedThrough(meeting(shielded, { foe }), casts('foe', 'magic-missile', 'me'), rolls(), [
      'shield@Spellcasting/1',
    ]);
    expect(asked[0].options.map(({ name }) => name)).toContain('shield');
    expect(done).not.toContainEqual(expect.objectContaining({ is: 'hurt', who: 'me' }));
  });

  it('asks about a parry that turns the attack aside, and of no other', () => {
    const parry = { kind: 'parry', name: 'Parry', text: '', ac: 2 } as const;
    const me = dummy({ hp: 60, ac: 12, reactions: [parry] });
    const turned = askedThrough(meeting(me), strikes('foe', 'me'), rolls([9, 20]), ['Parry']);
    expect(turned.asked[0].options).toEqual([{ id: 'Parry', name: 'Parry', reaction: true }]);
    expect(turned.done).not.toContainEqual(expect.objectContaining({ is: 'hurt', who: 'me' }));
    expect(askedThrough(meeting(me), strikes('foe', 'me'), rolls([10, 20])).asked).toEqual([]);
  });

  it('asks a rogue about halving the damage of a hit', () => {
    const me = adventurerOf('rogue', 5, '5.2.1');
    const whole = askedThrough(meeting(me), strikes('foe', 'me'), rolls([19, 20], [6, 6]));
    const half = askedThrough(meeting(me), strikes('foe', 'me'), rolls([19, 20], [6, 6]), ['Uncanny Dodge']);
    const lost = (beats: readonly Beat[]) =>
      beats.reduce((sum, beat) => sum + (beat.is === 'hurt' && beat.who === 'me' ? beat.amount : 0), 0);
    expect([lost(whole.done), lost(half.done)]).toEqual([8, 4]);
  });

  it.each([
    ['5.1', [3, 4, 5, 6, 7, 8, 9]],
    ['5.2.1', [3]],
  ] as const)(
    'asks about a counterspell by %s, from every slot it does more out of, at a cantrip too',
    (edition, slots) => {
      const me = casterOf({ counterspell: 3 });
      const foe = casterOf({ 'sacred-flame': 0, 'guiding-bolt': 1 });
      const met = meeting(me, { foe, edition });
      const bolt = askedThrough(met, casts('foe', 'guiding-bolt', 'me'), rolls([1, 20]), [
        'counterspell@Spellcasting/3',
      ]);
      expect(bolt.asked[0]).toMatchObject({ about: { is: 'casts', who: 'foe', name: 'guiding-bolt', level: 1 } });
      expect(bolt.asked[0].options.map(({ slot }) => slot)).toEqual(slots);
      expect(bolt.done).not.toContainEqual(expect.objectContaining({ is: 'attack' }));
      const flame = askedThrough(met, casts('foe', 'sacred-flame', 'me'), rolls());
      expect(flame.asked[0].about).toMatchObject({ is: 'casts', name: 'sacred-flame' });
    }
  );

  it('is not spent by one left to itself on a spell of the first level', () => {
    const foe = casterOf({ 'guiding-bolt': 1, 'scorching-ray': 2 });
    const thrown = (spell: string) =>
      reactionsOf(casts('foe', spell, 'me')(meeting(casterOf({ counterspell: 3 }), { foe })(), rolls([1, 20])), 'me');
    expect(thrown('guiding-bolt')).toEqual([]);
    expect(thrown('scorching-ray')).toEqual(['Counterspell']);
  });
});
