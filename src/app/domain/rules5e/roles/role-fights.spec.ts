import { PUSH, weapon } from '@axe/domain/rules5e/adventurer-kit';
import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { hasCondition } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { type BlowRange, modeOfBlow, rollSave, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { castsOf, scaled, strike } from '@axe/domain/rules5e/blows';
import { isCowed, isProofAgainst } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { inflict } from '@axe/domain/rules5e/harm';
import {
  type AttackAction,
  type Creature,
  modifierOf,
  type RulesEdition,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { actionNamed } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const NEWER: RulesEdition = '5.2.1';
const OLDER: RulesEdition = '5.1';
const NEAR: BlowRange = { far: false, long: false };

/** An adventurer of a calling with the books of its edition to choose its spells out of. */
function made(role: AdventurerRole, level: number, edition: RulesEdition = NEWER): Creature {
  return adventurerOf(role, level, edition, { spells: rulesShelf(edition).spells });
}

/** A fight of one adventurer beside a friend, with a foe that is hard to bring down next to it. */
function fight(me: Creature, edition: RulesEdition = NEWER, foe: Partial<Creature> = {}, friend: Creature = dummy()) {
  const battle = battleOf(
    [
      ['me', me, 5, 5],
      ['foe', dummy({ hp: 200, ...foe }), 6, 5],
      ['friend', friend, 4, 5],
    ],
    { edition }
  );
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe'), friend: fighterIn(battle, 'friend') };
}

/** Whether something can be done now, by its key. */
function isReady(battle: Battle, who: Fighter, key: string): boolean {
  return handUsesOf(battle, who).some((use) => use.key === key && use.isReady);
}

/** The blow of a name an adventurer strikes. */
function blowOf(who: Fighter, name: string): AttackAction {
  return actionNamed(who, name) as AttackAction;
}

const HIT = [15, 20] as const;
const frightens = (battle: Battle, by: Fighter, target: Fighter) =>
  inflict(
    battle,
    by,
    target,
    { conditions: [{ is: 'frightened', until: 'minute' }] },
    { name: 'Dread', by: by.id },
    {},
    rolls()
  );

describe('the aura of courage', () => {
  it('keeps those near a paladin of the newer rules from fear, ten feet about it and thirty from the eighteenth level', () => {
    const holds = (level: number, edition: RulesEdition, cells: number): boolean => {
      const { battle, me, friend } = fight(made('paladin', level, edition), edition);
      friend.at = me.at - cells;
      return isProofAgainst(battle, friend, 'frightened', 'foe');
    };
    expect([holds(9, NEWER, 1), holds(10, NEWER, 1), holds(10, NEWER, 2), holds(10, NEWER, 3)]).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect([holds(17, NEWER, 3), holds(18, NEWER, 3)]).toEqual([false, true]);
    expect([holds(9, OLDER, 1), holds(10, OLDER, 1), holds(18, OLDER, 3)]).toEqual([false, true, true]);
  });

  it('keeps the paladin itself and none of the other side, and lapses while it cannot act', () => {
    const { battle, me, foe, friend } = fight(made('paladin', 10));
    const proof = (who: Fighter) => isProofAgainst(battle, who, 'frightened', 'x');
    expect([me, friend, foe].map(proof)).toEqual([true, true, false]);
    me.effects.push({ name: 'Hold', from: 'foe', condition: 'incapacitated' });
    expect([me, friend].map(proof)).toEqual([false, false]);
  });

  it('lays aside the fear of a friend that comes into it, which is back as it leaves', () => {
    const { battle, me, foe, friend } = fight(made('paladin', 10));
    friend.at = me.at - 4;
    frightens(battle, foe, friend);
    expect([hasCondition(friend, 'frightened'), isCowed(battle, friend)]).toEqual([true, true]);
    friend.at = me.at - 2;
    expect(isCowed(battle, friend)).toBe(false);
    friend.at = me.at - 4;
    expect(isCowed(battle, friend)).toBe(true);
  });
});

describe('what else a paladin has', () => {
  it('is always warded from fiends and their like from the fifteenth level of the older rules', () => {
    const wards = (level: number, edition: RulesEdition, type: Creature['type']): [boolean, string] => {
      const paladin = made('paladin', level, edition);
      const traits = paladin.traits?.filter(({ lends }) => !lends);
      const { battle, me, foe } = fight({ ...paladin, traits }, edition, { type });
      return [isProofAgainst(battle, me, 'charmed', 'foe'), modeOfBlow(battle, foe, me, NEAR)];
    };
    expect(wards(14, OLDER, 'fiend')).toEqual([false, 'plain']);
    expect(wards(15, OLDER, 'fiend')).toEqual([true, 'disadvantage']);
    expect(wards(15, OLDER, 'humanoid')).toEqual([false, 'plain']);
    expect(wards(15, NEWER, 'fiend')).toEqual([false, 'plain']);
  });

  it('breathes in place of one of its two blows by the newer rules, out of the same uses either way', () => {
    const { battle, me, foe } = fight(made('paladin', 5));
    const [cone, line] = ['action/deed/Breath Weapon (Cone)', 'action/deed/Breath Weapon (Line)'];
    const strikes = () =>
      dealtTo(doByHand(battle, me, { key: 'action/blow/Longsword', targets: ['foe'] }, rolls(HIT)) ?? [], 'foe');
    expect(strikes()).toMatchObject({ slashing: expect.any(Number) });
    expect([isReady(battle, me, cone), isReady(battle, me, line)]).toEqual([true, true]);
    const burnt = doByHand(battle, me, { key: cone, at: foe.at }, rolls([1, 20]));
    expect(dealtTo(burnt ?? [], 'foe')).toMatchObject({ fire: expect.any(Number) });
    expect(me.used).toEqual({ 'Breath Weapon': 1 });
    expect(strikes()).toEqual({});
  });

  it('breathes with its whole action by the older rules, and by the newer until it strikes twice', () => {
    for (const [level, edition, key] of [
      [4, NEWER, 'action/deed/Breath Weapon (Line)'],
      [5, OLDER, 'action/deed/Breath Weapon'],
    ] as const) {
      const { battle, me, foe } = fight(made('paladin', level, edition), edition);
      expect(dealtTo(doByHand(battle, me, { key, at: foe.at }, rolls([1, 20])) ?? [], 'foe')).toMatchObject({
        fire: expect.any(Number),
      });
      expect([me.spent.action, isReady(battle, me, 'action/blow/Longsword')]).toEqual([true, false]);
    }
  });

  it('abjures none it cannot see', () => {
    const abjured = (veiled: boolean): boolean => {
      const { battle, me, foe } = fight(made('paladin', 9));
      if (veiled) foe.effects.push({ name: 'Veil', from: 'foe', condition: 'invisible' });
      doByHand(battle, me, { key: 'action/deed/Abjure Foes', targets: ['foe'] }, rolls([1, 20]));
      return hasCondition(foe, 'frightened');
    };
    expect([abjured(false), abjured(true)]).toEqual([true, false]);
  });
});

describe('what a barbarian does', () => {
  const SPELLS = casterOf({ 'cure-wounds': 1 }).actions!.find((one) => one.kind === 'spells') as SpellsAction;

  it('casts no spell while it rages, by either edition', () => {
    for (const edition of [NEWER, OLDER]) {
      const barbarian = made('barbarian', 1, edition);
      const { battle, me } = fight({ ...barbarian, actions: [...barbarian.actions!, SPELLS] }, edition);
      const casts = () => castsOf(battle, me, 'action').length > 0;
      expect(casts(), edition).toBe(true);
      expect(doByHand(battle, me, { key: 'bonus/deed/Rage' }, rolls()), edition).not.toBeNull();
      expect(casts(), edition).toBe(false);
    }
  });

  it('gains as many temporary hit points as its proficiency bonus as it rushes', () => {
    const gained = (level: number): number => {
      const { battle, me } = fight(made('barbarian', level));
      doByHand(battle, me, { key: 'bonus/deed/Adrenaline Rush' }, rolls());
      expect(me.spent.dashed).toBe(me.creature.speed.walk);
      return me.tempHp;
    };
    expect([gained(4), gained(5)]).toEqual([2, 3]);
  });

  it('strikes terror into the foes about it from the fourteenth level of the newer rules, once a day', () => {
    const key = 'bonus/deed/Intimidating Presence';
    const offered = (level: number, edition: RulesEdition): boolean => {
      const { battle, me } = fight(made('barbarian', level, edition), edition);
      return isReady(battle, me, key);
    };
    expect([offered(13, NEWER), offered(14, NEWER), offered(14, OLDER)]).toEqual([false, true, false]);
    const barbarian = made('barbarian', 14);
    const { battle, me, foe, friend } = fight(barbarian);
    foe.at = me.at + 6;
    const beats = doByHand(battle, me, { key }, rolls([1, 20])) ?? [];
    expect(beats).toContainEqual(
      expect.objectContaining({ is: 'save', dc: 8 + 5 + modifierOf(barbarian.scores[0]), ability: 'wis' })
    );
    expect([foe, friend].map((one) => hasCondition(one, 'frightened'))).toEqual([true, false]);
    expect(isReady(battle, me, key)).toBe(false);
    expect(hasCondition(foe, 'frightened')).toBe(true);
    endTurn(battle, foe, rolls([20, 20]));
    expect(hasCondition(foe, 'frightened')).toBe(false);
  });
});

describe('what a monk does', () => {
  const PLAIN = 'bonus/deed/Patient Defense';
  const FOCUS = 'bonus/deed/Patient Defense (Focus)';

  it('disengages for nothing by the newer rules, and dodges besides for a point', () => {
    const plain = fight(made('monk', 2));
    expect(doByHand(plain.battle, plain.me, { key: PLAIN }, rolls())).not.toBeNull();
    expect([plain.me.spent.slipped, plain.me.used, plain.me.effects]).toEqual([true, {}, []]);
    const { battle, me, foe } = fight(made('monk', 2));
    const better = () => saveOddsOf(battle, me, 'dex', { name: 'x', by: undefined }).mode;
    expect([modeOfBlow(battle, foe, me, NEAR), better()]).toEqual(['plain', 'plain']);
    expect(doByHand(battle, me, { key: FOCUS }, rolls())).not.toBeNull();
    expect([me.spent.slipped, me.used, me.tempHp]).toEqual([true, { Ki: 1 }, 0]);
    expect([modeOfBlow(battle, foe, me, NEAR), better()]).toEqual(['disadvantage', 'advantage']);
    beginTurn(battle, me, rolls());
    expect([modeOfBlow(battle, foe, me, NEAR), better()]).toEqual(['plain', 'plain']);
  });

  it('spends a point to dodge by the older rules, and stays within reach of those about it', () => {
    const { battle, me, foe } = fight(made('monk', 2, OLDER), OLDER);
    expect(doByHand(battle, me, { key: PLAIN }, rolls())).not.toBeNull();
    expect([me.spent.slipped, me.used]).toEqual([undefined, { Ki: 1 }]);
    expect(modeOfBlow(battle, foe, me, NEAR)).toBe('disadvantage');
    expect(saveOddsOf(battle, me, 'dex', { name: 'x', by: undefined }).mode).toBe('advantage');
    expect(handUsesOf(battle, me).some(({ key }) => key === FOCUS)).toBe(false);
  });

  it('gains two rolls of its die in temporary hit points with it from the tenth level', () => {
    const gained = (level: number): number => {
      const { battle, me } = fight(made('monk', level));
      doByHand(battle, me, { key: FOCUS }, rolls([3, 8], [5, 8]));
      return me.tempHp;
    };
    expect([gained(9), gained(10)]).toEqual([0, 8]);
  });

  it('turns the blows of its fists into force where that does more, from the sixth level of the newer rules', () => {
    const dealt = (level: number, edition: RulesEdition) => {
      const { battle, me, foe } = fight(made('monk', level, edition), edition, { resists: ['bludgeoning'] });
      return Object.keys(dealtTo(strike(battle, me, blowOf(me, 'Unarmed Strike'), foe, rolls(HIT)), 'foe'));
    };
    expect([dealt(5, NEWER), dealt(6, NEWER), dealt(6, OLDER)]).toEqual([['bludgeoning'], ['force'], ['bludgeoning']]);
  });
});

describe('what a ranger, a rogue and a warlock do', () => {
  it('has a ranger strike one already hurt harder in the turn of somebody else as well, but once in it', () => {
    for (const edition of [NEWER, OLDER]) {
      const { battle, me, foe } = fight(made('ranger', 3, edition), edition);
      foe.hp -= 1;
      battle.turn = 'foe';
      const sword = blowOf(me, 'Shortsword');
      const strikes = () => dealtTo(strike(battle, me, sword, foe, rolls(HIT)), 'foe').piercing;
      expect(strikes() - strikes(), edition).toBe(5);
    }
  });

  it('has a rogue lose the aim it took as its turn ends', () => {
    const { battle, me, foe } = fight(made('rogue', 3));
    expect(doByHand(battle, me, { key: 'bonus/deed/Steady Aim' }, rolls())).not.toBeNull();
    expect(modeOfBlow(battle, me, foe, NEAR)).toBe('advantage');
    endTurn(battle, me, rolls());
    battle.turn = 'foe';
    expect(modeOfBlow(battle, me, foe, NEAR)).toBe('plain');
  });

  it('has a tiefling of the older rules answer harm with a rebuke a level above its own, once and out of no slot', () => {
    const rebukes = (level: number) => {
      const { battle, me } = fight(made('warlock', level, OLDER), OLDER);
      const all = () => castsOf(battle, me, 'reaction').filter(({ cast }) => cast?.spell.id === 'hellish-rebuke');
      const [first] = all();
      const dice = first?.cast && scaled(me, first.cast).fail?.damage?.map((roll) => roll.dice);
      me.used['spell:hellish-rebuke'] = 1;
      return { level: first?.cast?.level, slot: first?.cast?.slot, dice, after: all().length };
    };
    expect(rebukes(3)).toEqual({ level: 2, slot: undefined, dice: ['3d10'], after: 0 });
  });
});

describe('the mastery that pushes', () => {
  const maul = weapon('Maul', ['1d4', 'bludgeoning'], { mod: 3, skill: 2 }, { reach: 5 }, { effect: PUSH });

  it('pushes one no larger than large ten feet, and only hurts a larger one', () => {
    const pushed = (size: Creature['size']): [number, boolean] => {
      const battle = battleOf([
        ['me', dummy({ actions: [maul] }), 5, 5],
        ['foe', dummy({ hp: 200, size }), 6, 5],
      ]);
      const [me, foe] = ['me', 'foe'].map((id) => fighterIn(battle, id));
      const dealt = dealtTo(strike(battle, me, maul, foe, rolls(HIT)), 'foe');
      return [feetBetween(battle.ground.grid, me, foe), (dealt.bludgeoning ?? 0) > 0];
    };
    expect([pushed('medium'), pushed('large'), pushed('huge')]).toEqual([
      [15, true],
      [15, true],
      [5, true],
    ]);
  });
});

describe('the inspiration of a bard', () => {
  it('reaches one that sees it but hears nothing by the newer rules, and only one that hears it by the older', () => {
    const inspired = (edition: RulesEdition, condition?: 'deafened'): number => {
      const { battle, me, friend } = fight(made('bard', 1, edition), edition);
      if (condition) friend.effects.push({ name: 'Din', from: 'foe', condition });
      const key = 'bonus/deed/Bardic Inspiration';
      const beats = doByHand(battle, me, { key, targets: ['friend'] }, rolls());
      if (!beats) return 0;
      const save = rollSave(battle, friend, 'wis', 8, { name: 'x', by: undefined }, rolls([5, 20], [6, 6]));
      return save.beat.is === 'save' ? save.beat.roll.total - 5 : 0;
    };
    expect([inspired(NEWER), inspired(OLDER)]).toEqual([6, 6]);
    expect([inspired(NEWER, 'deafened'), inspired(OLDER, 'deafened')]).toEqual([6, 0]);
  });
});
