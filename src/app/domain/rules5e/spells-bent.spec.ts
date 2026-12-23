import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { rollToHold, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { castAhead, castsOf, strike } from '@axe/domain/rules5e/blows';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import { restLong, restShort } from '@axe/domain/rules5e/resting';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { actionNamed } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const NEWER: RulesEdition = '5.2.1';
const OLDER: RulesEdition = '5.1';

const made = (role: AdventurerRole, level: number, edition: RulesEdition, seed?: string): Creature =>
  adventurerOf(role, level, edition, { spells: rulesShelf(edition).spells, seed });

/** A warlock of a level that was taught something. */
function taught(name: string, level: number, edition: RulesEdition): Creature {
  for (let at = 0; at < 200; at++) {
    const one = made('warlock', level, edition, `seed ${at}`);
    if (one.traits?.some((trait) => trait.name === name)) return one;
  }
  throw new Error(`no warlock of level ${level} with ${name}`);
}

function fight(me: Creature, edition: RulesEdition, foe: Partial<Creature> = {}) {
  const battle = battleOf(
    [
      ['me', me, 5, 5],
      ['foe', dummy({ hp: 200, ac: 5, ...foe }), 7, 5],
      ['friend', dummy({ hp: 50 }), 1, 1],
    ],
    { edition }
  );
  const [one, enemy, friend] = ['me', 'foe', 'friend'].map((id) => fighterIn(battle, id));
  return { battle, me: one, foe: enemy, friend };
}

const cast = (battle: Battle, key: string, targets?: string[], draw: Draw = rolls()): Beat[] | null =>
  doByHand(battle, fighterIn(battle, 'me'), { key, ...(targets ? { targets } : {}) }, draw);

describe('the mark of a ranger by the newer rules', () => {
  const MARK = 'bonus/spell/hunters-mark/0';
  const marked = (level: number) => {
    const one = fight(made('ranger', level, NEWER), NEWER);
    expect(cast(one.battle, MARK, ['foe'])).not.toBeNull();
    const beats = strike(one.battle, one.me, actionNamed(one.me, 'Longbow') as AttackAction, one.foe, rolls());
    const struck = beats.find((beat) => beat.is === 'attack');
    return { ...one, mode: struck?.is === 'attack' ? struck.roll.mode : undefined, dealt: dealtTo(beats, 'foe') };
  };

  it('makes its quarry easier for it alone to hit from level 17, and harms it by a d10 at level 20', () => {
    expect([16, 17].map((level) => marked(level).mode)).toEqual(['plain', 'advantage']);
    expect([19, 20].map((level) => marked(level).dealt.force)).toEqual([4, 6]);
    const { battle, foe, friend } = marked(17);
    const other = strike(battle, friend, actionNamed(friend, 'Club') as AttackAction, foe, rolls());
    expect(other.find((beat) => beat.is === 'attack')).toMatchObject({ roll: { mode: 'plain' } });
  });

  it('is held through any harm from level 13', () => {
    const holds = (level: number): string | undefined => {
      const { battle, me } = marked(level);
      hurt(battle, me, [{ type: 'fire', amount: 30 }], { name: 'x', by: 'foe' }, rolls([1, 20]));
      return me.holding;
    };
    expect([12, 13].map(holds)).toEqual([undefined, 'hunters-mark']);
    const { battle, me } = marked(13);
    me.holding = 'fog-cloud';
    hurt(battle, me, [{ type: 'fire', amount: 30 }], { name: 'x', by: 'foe' }, rolls([1, 20]));
    expect(me.holding).toBeUndefined();
  });
});

describe('the blast of a warlock that was taught more of it', () => {
  it('reaches as far as each edition has it', () => {
    const range = (level: number, edition: RulesEdition) => {
      const { battle, me } = fight(taught('Eldritch Spear', level, edition), edition);
      return castsOf(battle, me, 'action').find(({ cast: one }) => one?.spell.id === 'eldritch-blast')?.cast?.spell
        .range;
    };
    expect([range(5, OLDER), range(5, NEWER), range(9, NEWER)]).toEqual([300, 270, 390]);
  });

  it('pushes each time it hits, as far as is chosen, one no larger than large by the newer rules', () => {
    const pushed = (edition: RulesEdition, picks: string[], foe: Partial<Creature> = {}) => {
      const me = taught('Repelling Blast', 5, edition);
      const make = () => fight(me, edition, foe).battle;
      const blast = (battle: Battle, draw: Draw) => cast(battle, 'action/spell/eldritch-blast/0', ['foe', 'foe'], draw);
      const { asked, battle } = askedThrough(make, blast, rolls(), picks);
      return [asked.filter(({ about }) => about.is === 'moves').length, fighterIn(battle, 'foe').at % 20];
    };
    for (const edition of [NEWER, OLDER]) {
      expect(pushed(edition, ['push-10', 'push-5'])).toEqual([2, 10]);
      expect(pushed(edition, [])).toEqual([2, 7]);
    }
    expect(pushed(NEWER, ['push-10'], { size: 'huge' })).toEqual([0, 7]);
    expect(pushed(OLDER, ['push-10', 'push-10'], { size: 'huge' })).toEqual([2, 11]);
  });

  it('is kept from pushing by one left to itself where a friend stands beside whom it hits', () => {
    const at = (beside: boolean): number => {
      const { battle, foe, friend } = fight(taught('Repelling Blast', 5, NEWER), NEWER);
      if (beside) friend.at = foe.at + 20;
      cast(battle, 'action/spell/eldritch-blast/0', ['foe', 'foe']);
      return foe.at % 20;
    };
    expect([at(false), at(true)]).toEqual([11, 7]);
  });
});

it('has a warlock of fiendish vigor gain the most of its spell by the newer rules, before a fight and in it', () => {
  const gains = (edition: RulesEdition) => {
    const { battle, me } = fight(taught('Fiendish Vigor', 3, edition), edition);
    castAhead(battle, me, rolls([1, 4], [1, 4]));
    const ahead = me.tempHp;
    me.tempHp = 0;
    cast(battle, 'action/spell/false-life/0', undefined, rolls([1, 4], [1, 4]));
    return [ahead, me.tempHp];
  };
  expect([gains(NEWER), gains(OLDER)]).toEqual([
    [12, 12],
    [5, 5],
  ]);
});

it('has an eldritch mind go on concentrating with advantage, and roll no other save so', () => {
  const { battle, me } = fight(taught('Eldritch Mind', 5, NEWER), NEWER);
  const { beat } = rollToHold(battle, me, 'hex', 10, 'foe', rolls());
  expect(beat).toMatchObject({ roll: { mode: 'advantage' } });
  expect(saveOddsOf(battle, me, 'con', { name: 'x', by: 'foe' }).mode).toBe('plain');
});

it('has a wizard cast its signature spells once without a slot between any two rests', () => {
  for (const edition of [NEWER, OLDER]) {
    const { me } = fight(made('wizard', 20, edition), edition);
    const spells = me.creature.actions!.flatMap((one) => (one.kind === 'spells' ? one.spells : []));
    const signed = spells.filter(({ shortRest }) => shortRest).map(({ spell }) => spell);
    expect(signed).toHaveLength(2);
    me.used = Object.fromEntries([...signed, 'misty-step'].map((id) => [`spell:${id}`, 1]));
    restShort(me, rolls());
    expect(me.used).toEqual({ 'spell:misty-step': 1 });
    restLong(me, edition);
    expect(me.used).toEqual({});
  }
});

it('has a sorcerer call up its dragon without concentrating from level 18, for a minute', () => {
  const ways = (level: number): string[] => {
    const { battle, me } = fight(made('sorcerer', level, NEWER), NEWER);
    return handUsesOf(battle, me)
      .map(({ key }) => key)
      .filter((key) => key.startsWith('action/spell/summon-dragon/0/'));
  };
  const kinds = ['fire', 'acid', 'cold', 'lightning', 'poison'];
  const twofold = kinds.flatMap((kind) => [kind, `${kind}+unfocused`]);
  expect([ways(17), ways(18)]).toEqual([[], twofold.map((way) => `action/spell/summon-dragon/0/${way}`)]);
  const { battle, me } = fight(made('sorcerer', 18, NEWER), NEWER);
  doByHand(battle, me, { key: 'action/spell/summon-dragon/0/fire+unfocused', at: me.at + 20 }, rolls());
  expect([me.holding, battle.fighters.length]).toEqual([undefined, 4]);
  me.spent = freshTurn();
  doByHand(battle, me, { key: 'action/spell/summon-dragon/5/cold', at: me.at - 3 }, rolls());
  expect([me.holding, battle.fighters.length]).toEqual(['summon-dragon', 5]);
});

it('has a barbarian sense danger while it can act, and by the older rules neither blind nor deaf', () => {
  const senses = (edition: RulesEdition, condition: 'blinded' | 'deafened' | 'incapacitated') => {
    const { battle, me } = fight(made('barbarian', 2, edition), edition);
    me.effects = [{ name: 'x', from: 'x', condition }];
    return saveOddsOf(battle, me, 'dex', { name: 'x', by: 'foe' }).mode;
  };
  expect((['blinded', 'deafened', 'incapacitated'] as const).map((one) => senses(NEWER, one))).toEqual([
    'advantage',
    'advantage',
    'plain',
  ]);
  expect((['blinded', 'deafened', 'incapacitated'] as const).map((one) => senses(OLDER, one))).toEqual([
    'plain',
    'plain',
    'plain',
  ]);
});
