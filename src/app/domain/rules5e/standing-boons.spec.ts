import { type Battle, type Beat, boonsOf, type EffectOn, type Fighter, hasCondition } from '@axe/domain/rules5e/battle';
import { modeOfBlow, rollDeathSave, type SaveAgainst, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { conditionsOf, feetLeft, isCowed, LOSES_TURN, speedOf } from '@axe/domain/rules5e/conditions';
import { endCured } from '@axe/domain/rules5e/curing';
import { moverOf } from '@axe/domain/rules5e/gait';
import { againstOf, askSaves, bring, grant, hurt, inflict } from '@axe/domain/rules5e/harm';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { type AttackAction, type ConditionName, type Creature, type SaveAction } from '@axe/domain/rules5e/rules-data';
import { endTurn } from '@axe/domain/rules5e/turn-bounds';
import { doPlain } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const BY = { by: 'foe', name: 'x' };
const NEAR = { far: false, long: false };
const FAR = { far: true, long: false };

/** How a fighter saves with an ability against what is told. */
function saves(
  battle: Battle,
  who: Fighter,
  ability: 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha',
  what: Partial<SaveAgainst>
) {
  return saveOddsOf(battle, who, ability, { name: 'x', by: undefined, ...what }).mode;
}

/** How a fighter saves against being brought under a condition. */
function against(battle: Battle, who: Fighter, is: ConditionName, ability: 'str' | 'dex' | 'con' | 'wis' = 'wis') {
  return saves(battle, who, ability, { brings: [is] });
}

/** A monster of the books facing `a`, with friends of its own as given, each by its id and its cell. */
function facing(
  edition: '5.1' | '5.2.1',
  monster: string,
  friends: readonly (readonly [monster: string, col: number, row: number])[] = []
) {
  const shelf = rulesShelf(edition);
  const battle = battleOf(
    [
      ['foe', shelf.monster(monster), 8, 5],
      ['a', dummy({ hp: 100 }), 7, 5],
      ...friends.map(([id, col, row], at) => [`foe${at}`, shelf.monster(id), col, row] as const),
    ],
    { edition }
  );
  return { battle, foe: fighterIn(battle, 'foe'), a: fighterIn(battle, 'a') };
}

describe('what a trait gives its creature against some saves', () => {
  it('has the devout, and those of two heads, resist what the books tell of each', () => {
    const cultist = facing('5.1', 'cultist');
    expect(against(cultist.battle, cultist.foe, 'frightened')).toBe('advantage');
    expect(against(cultist.battle, cultist.foe, 'charmed')).toBe('advantage');
    expect(against(cultist.battle, cultist.foe, 'stunned')).toBe('plain');
    for (const id of ['ettin', 'death-dog']) {
      const { battle, foe } = facing('5.1', id);
      const headed = ['blinded', 'charmed', 'deafened', 'frightened', 'stunned', 'unconscious'] as const;
      expect(headed.map((is) => against(battle, foe, is))).toEqual(headed.map(() => 'advantage'));
      expect(against(battle, foe, 'paralyzed')).toBe('plain');
    }
  });

  it('has a duergar resist poison, spells, charm and paralysis, and nothing else', () => {
    const { battle, foe } = facing('5.1', 'duergar');
    expect(against(battle, foe, 'charmed')).toBe('advantage');
    expect(against(battle, foe, 'paralyzed')).toBe('advantage');
    expect(saves(battle, foe, 'con', { deals: ['poison'] })).toBe('advantage');
    expect(saves(battle, foe, 'dex', { spell: true })).toBe('advantage');
    expect(saves(battle, foe, 'dex', { magic: true })).toBe('plain');
    expect(against(battle, foe, 'frightened')).toBe('plain');
  });

  it('has a deep gnome resist magic with its mind alone', () => {
    const { battle, foe } = facing('5.1', 'gnome-deep-svirfneblin');
    for (const mind of ['int', 'wis', 'cha'] as const) {
      expect(saves(battle, foe, mind, { spell: true })).toBe('advantage');
      expect(saves(battle, foe, mind, { magic: true })).toBe('advantage');
      expect(saves(battle, foe, mind, {})).toBe('plain');
    }
    expect(saves(battle, foe, 'dex', { spell: true })).toBe('plain');
  });

  it('has the sure of foot resist being knocked down with strength and nimbleness alone', () => {
    const { battle, foe } = facing('5.1', 'goat');
    expect(against(battle, foe, 'prone', 'str')).toBe('advantage');
    expect(against(battle, foe, 'prone', 'dex')).toBe('advantage');
    expect(against(battle, foe, 'prone', 'con')).toBe('plain');
    expect(against(battle, foe, 'restrained', 'str')).toBe('plain');
  });
});

describe('what a trait gives those about its creature', () => {
  const turning = againstOf({ fail: { gives: { flees: 'turned' } } }, { name: 'Turn Undead' }, 'a');

  it('has a lich, and a ghast with the ghouls near it, resist being turned', () => {
    const { battle, foe } = facing('5.1', 'ghast', [
      ['ghoul', 8, 11],
      ['ghoul', 8, 13],
      ['zombie', 9, 5],
    ]);
    const near = ['foe0', 'foe1', 'foe2'].map((id) => saves(battle, fighterIn(battle, id), 'wis', turning));
    expect(near).toEqual(['advantage', 'plain', 'plain']);
    expect(saves(battle, foe, 'wis', turning)).toBe('advantage');
    expect(against(battle, foe, 'frightened')).toBe('plain');
    foe.dead = true;
    expect(saves(battle, fighterIn(battle, 'foe0'), 'wis', turning)).toBe('plain');
    const lich = facing('5.1', 'lich');
    expect(saves(lich.battle, lich.foe, 'wis', turning)).toBe('advantage');
  });

  it('has a captain lend those beside it what it has while it can act', () => {
    const { battle, foe, a } = facing('5.2.1', 'hobgoblin-captain', [
      ['hobgoblin-warrior', 8, 7],
      ['hobgoblin-warrior', 8, 8],
    ]);
    const [near, off] = [fighterIn(battle, 'foe0'), fighterIn(battle, 'foe1')];
    expect([foe, near, off, a].map((one) => saves(battle, one, 'con', {}))).toEqual([
      'advantage',
      'advantage',
      'plain',
      'plain',
    ]);
    a.at = 5 * 20 + 2;
    expect([foe, near, off].map((one) => modeOfBlow(battle, one, a, FAR))).toEqual(['advantage', 'advantage', 'plain']);
    expect(rollDeathSave(battle, near, rolls()).roll.faces).toHaveLength(2);
    foe.effects.push({ name: 'x', from: 'a', condition: 'stunned' });
    expect([foe, near].map((one) => saves(battle, one, 'con', {}))).toEqual(['plain', 'plain']);
  });

  it('keeps a bearded devil from fear while it sees a friend within 30 feet', () => {
    const { battle, foe } = facing('5.1', 'bearded-devil', [['imp', 8, 11]]);
    const fear = { is: 'frightened' as const };
    const imp = fighterIn(battle, 'foe0');
    bring(battle, foe, fear, { name: 'x', by: 'a' });
    expect(conditionsOf(foe)).toEqual([]);
    imp.at += 20;
    bring(battle, foe, fear, { name: 'x', by: 'a' });
    expect(isCowed(battle, foe)).toBe(true);
    imp.at -= 20;
    expect(isCowed(battle, foe)).toBe(false);
    imp.hidden = 30;
    expect(isCowed(battle, foe)).toBe(false);
    foe.effects.push({ name: 'y', from: 'a', condition: 'blinded' });
    expect(isCowed(battle, foe)).toBe(true);
  });
});

describe('what a trait gives a creature by how it is', () => {
  it('has the bloodied fight the harder, each with the blows and the saves the books tell of', () => {
    const berserker = facing('5.2.1', 'berserker');
    const modes = ({ battle, foe, a }: ReturnType<typeof facing>) => [
      modeOfBlow(battle, foe, a, NEAR),
      modeOfBlow(battle, foe, a, FAR),
      saves(battle, foe, 'wis', {}),
    ];
    const settings = (at: ReturnType<typeof facing>) => {
      at.a.at = 5 * 20 + 2;
      return at;
    };
    expect(modes(settings(berserker))).toEqual(['plain', 'plain', 'plain']);
    berserker.foe.hp = Math.floor(berserker.foe.maxHp / 2);
    expect(modes(berserker)).toEqual(['advantage', 'advantage', 'advantage']);
    const boar = settings(facing('5.2.1', 'boar'));
    boar.foe.hp = 1;
    expect(modes(boar)).toEqual(['advantage', 'advantage', 'plain']);
    const giant = settings(facing('5.2.1', 'giant-boar'));
    giant.foe.hp = 1;
    expect(modes(giant)).toEqual(['advantage', 'plain', 'plain']);
    giant.foe.hp = Math.floor(giant.foe.maxHp / 2) + 1;
    expect(modes(giant)).toEqual(['plain', 'plain', 'plain']);
  });

  it('makes a blurred form hard to hit till it can do nothing', () => {
    const { battle, foe, a } = facing('5.2.1', 'steam-mephit');
    expect(modeOfBlow(battle, a, foe, NEAR)).toBe('disadvantage');
    foe.effects.push({ name: 'x', from: 'a', condition: 'incapacitated' });
    expect(modeOfBlow(battle, a, foe, NEAR)).toBe('plain');
  });

  it('has an invisible stalker unseen for good', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, foe, a } = facing(edition, 'invisible-stalker');
      expect(hasCondition(foe, 'invisible')).toBe(true);
      expect(conditionsOf(foe)).toEqual(['invisible']);
      expect(modeOfBlow(battle, a, foe, NEAR)).toBe('disadvantage');
      expect(modeOfBlow(battle, foe, a, NEAR)).toBe('advantage');
    }
  });
});

describe('whom a trait has a creature strike the better', () => {
  it('has blood drive on those that smell it: from near by the older rules, and at all by the newer', () => {
    const older = facing('5.1', 'sahuagin');
    const newer = facing('5.2.1', 'sahuagin-warrior');
    for (const { a } of [older, newer]) a.at = 5 * 20 + 2;
    const modes = ({ battle, foe, a }: typeof older) => [NEAR, FAR].map((range) => modeOfBlow(battle, foe, a, range));
    expect([modes(older), modes(newer)]).toEqual([
      ['plain', 'plain'],
      ['plain', 'plain'],
    ]);
    for (const { a } of [older, newer]) a.hp--;
    expect([modes(older), modes(newer)]).toEqual([
      ['advantage', 'plain'],
      ['advantage', 'advantage'],
    ]);
  });

  it('has an assassin strike the better in its first turn at whoever has not had one', () => {
    const { battle, foe, a } = facing('5.1', 'assassin');
    battle.turn = 'foe';
    battle.order = ['foe', 'a'];
    expect(modeOfBlow(battle, foe, a, NEAR)).toBe('advantage');
    battle.order = ['a', 'foe'];
    expect(modeOfBlow(battle, foe, a, NEAR)).toBe('plain');
    battle.order = ['foe', 'a'];
    battle.turn = 'a';
    expect(modeOfBlow(battle, foe, a, NEAR)).toBe('plain');
    battle.turn = 'foe';
    battle.round = 2;
    expect(modeOfBlow(battle, foe, a, NEAR)).toBe('plain');
  });

  it('has a doppelganger strike the better at those caught by surprise, in the first round', () => {
    const { battle, foe, a } = facing('5.1', 'doppelganger');
    battle.order = ['a', 'foe'];
    expect(modeOfBlow(battle, foe, a, NEAR)).toBe('plain');
    a.effects.push({ name: LOSES_TURN, from: 'foe', until: 'targetEnd' });
    expect(modeOfBlow(battle, foe, a, NEAR)).toBe('plain');
    a.effects.push({ name: LOSES_TURN, from: 'a', until: 'targetEnd' });
    expect(modeOfBlow(battle, foe, a, NEAR)).toBe('advantage');
    battle.round = 2;
    expect(modeOfBlow(battle, foe, a, NEAR)).toBe('plain');
  });
});

describe('what resists magic', () => {
  const magical = (monster: string, name: string): SaveAction => {
    const { traits = [], ...kinds } = rulesShelf('5.1').monster(monster);
    const all = [...(kinds.actions ?? []), ...(kinds.legendary ?? [])];
    return [...all, ...traits].find((one) => one.name === name) as SaveAction;
  };

  it('is told by the words of what asks the save, whether a spell or no', () => {
    const marked = (monster: string, name: string) => magical(monster, name).byMagic === true;
    expect(marked('dryad', 'Fey Charm')).toBe(true);
    expect(marked('mummy', 'Dreadful Glare')).toBe(true);
    expect(marked('basilisk', 'Petrifying Gaze')).toBe(true);
    expect(marked('gorgon', 'Petrifying Breath')).toBe(false);
    expect(marked('solar', 'Blinding Gaze')).toBe(false);
    const { then } = rulesShelf('5.1').monster('cockatrice').actions?.[0] as AttackAction;
    expect(then?.byMagic).toBe(true);
  });

  it('is rolled the better against what a monster does by magic, now and as it is rolled again', () => {
    const warded: Partial<Creature> = {
      hp: 100,
      traits: [{ name: 'Magic Resistance', text: '', does: 'magicResistance' }],
    };
    const battle = battleOf(
      [
        ['foe', rulesShelf('5.1').monster('stone-golem'), 8, 5],
        ['a', dummy(warded), 7, 5],
      ],
      { edition: '5.1' }
    );
    const [foe, a] = [fighterIn(battle, 'foe'), fighterIn(battle, 'a')];
    const slow = magical('stone-golem', 'Slow');
    const [save] = askSaves(battle, foe, [a], slow, { name: slow.name }, rolls([2, 20], [3, 20]));
    expect(save).toMatchObject({ is: 'save', made: false, roll: { mode: 'advantage' } });
    expect(a.effects[0]).toMatchObject({ name: 'Slow', magic: true });
    const { byMagic, ...plain } = slow;
    expect(byMagic).toBe(true);
    a.effects = [];
    const [bare] = askSaves(battle, foe, [a], plain, { name: slow.name }, rolls([2, 20]));
    expect(bare).toMatchObject({ is: 'save', roll: { mode: 'plain' } });
    expect(a.effects[0].magic).toBeUndefined();
  });

  it('is rolled the better each time what magic laid is saved against once more', () => {
    const warded = dummy({ hp: 100, traits: [{ name: 'Magic Resistance', text: '', does: 'magicResistance' }] });
    const save = { ability: 'con' as const, dc: 30 };
    const again: [string, Partial<EffectOn>, (battle: Battle, a: Fighter) => Beat[]][] = [
      ['the end of its turn', { save }, (battle, a) => endTurn(battle, a, rolls())],
      [
        'a save held over',
        { hold: { at: 'end', save: 'con', dc: 30, tally: 3 } },
        (battle, a) => endTurn(battle, a, rolls()),
      ],
      ['harm', { onHurt: save }, (battle, a) => hurt(battle, a, [{ amount: 1, type: 'fire' }], BY, rolls())],
      ['an action spent on it', { shakes: save }, (battle, a) => doPlain(battle, a, 'escape', 'action', rolls())],
      ['a cure', { lingers: save }, (battle, a) => endCured(battle, a, [...a.effects], rolls())],
    ];
    const modes = (magic: Partial<EffectOn>) =>
      again.map(([name, on, of]) => {
        const battle = battleOf([
          ['a', warded, 7, 5],
          ['foe', dummy(), 12, 5],
        ]);
        const a = fighterIn(battle, 'a');
        a.effects.push({ name: 'Glare', from: 'foe', condition: 'poisoned', ...on, ...magic });
        const beat = of(battle, a).find((one) => one.is === 'save');
        return [name, beat?.is === 'save' && beat.roll.mode];
      });
    expect(modes({ magic: true })).toEqual(again.map(([name]) => [name, 'advantage']));
    expect(modes({})).toEqual(again.map(([name]) => [name, 'plain']));
    expect(modes({ name: 'web' })).toEqual(again.map(([name]) => [name, 'advantage']));
  });

  it('counts what a magic thing asks as magic', () => {
    const hero = rulesShelf('5.1').monster('knight');
    const [rope] = withGear(hero, ['rope-of-entanglement'], '5.1').actions!.slice(-1);
    expect(rope).toMatchObject({ kind: 'save', byMagic: true });
  });
});

describe('one magic does not bind', () => {
  function held(edition: '5.1' | '5.2.1', unbound: 'magic' | 'all') {
    const battle = battleOf(
      [
        ['a', dummy({ traits: [{ name: 'free', text: '', boon: { unbound } }] }), 7, 5],
        ['foe', dummy(), 8, 5],
      ],
      { edition }
    );
    return { battle, a: fighterIn(battle, 'a'), foe: fighterIn(battle, 'foe') };
  }
  const lay = (
    { battle, a, foe }: ReturnType<typeof held>,
    is: ConditionName,
    name: string,
    magic?: true
  ): string[] => {
    inflict(battle, foe, a, { conditions: [{ is }] }, { by: 'foe', name, ...(magic ? { magic } : {}) }, {}, rolls());
    return conditionsOf(a);
  };

  it.each(['5.1', '5.2.1'] as const)('is not paralyzed or restrained by a spell or any other magic, %s', (edition) => {
    for (const unbound of ['magic', 'all'] as const) {
      const at = held(edition, unbound);
      expect(lay(at, 'paralyzed', 'hold-person')).toEqual([]);
      expect(lay(at, 'restrained', 'Glare', true)).toEqual([]);
      expect(lay(at, 'stunned', 'hold-person')).toEqual(['stunned']);
      expect(lay(at, 'restrained', 'Net')).toEqual(['stunned', 'restrained']);
    }
  });

  it('is rid of what magic held it by as it comes to be so, and of nothing else', () => {
    const { battle, a, foe } = held('5.1', 'magic');
    a.creature = dummy();
    lay({ battle, a, foe }, 'restrained', 'web');
    lay({ battle, a, foe }, 'paralyzed', 'Glare', true);
    lay({ battle, a, foe }, 'restrained', 'Net');
    lay({ battle, a, foe }, 'poisoned', 'web');
    grant(battle, a, { unbound: 'magic' }, { by: 'a', name: 'ring' }, rolls());
    expect(a.effects.flatMap(({ name, condition }) => (condition ? [[name, condition]] : []))).toEqual([
      ['Net', 'restrained'],
      ['web', 'poisoned'],
    ]);
  });

  it('is slowed by no magic and by no ground, but by all else', () => {
    const { battle, a } = held('5.1', 'magic');
    a.effects.push({ name: 'slow', from: 'foe', boon: { speedTimes: 0.5 } });
    a.effects.push({ name: 'Glare', from: 'foe', boon: { speed: -10 }, magic: true });
    expect([speedOf(battle, a), moverOf(a).sureFooted]).toEqual([30, true]);
    a.effects.push({ name: 'longstrider', from: 'foe', boon: { speed: 10 } });
    expect(speedOf(battle, a)).toBe(40);
    a.effects.push({ name: 'Mud', from: 'foe', boon: { speed: -10 } });
    expect(speedOf(battle, a)).toBe(30);
    a.creature = dummy();
    expect([speedOf(battle, a), moverOf(a).sureFooted]).toEqual([10, false]);
  });

  it('slips out of a grasp and of bonds of no magic for five feet as it sets off, where that is of its boon', () => {
    const at = held('5.1', 'all');
    const { battle, a, foe } = at;
    foe.reacted = true;
    lay(at, 'grappled', 'Grasp');
    lay(at, 'restrained', 'Net');
    expect([speedOf(battle, a), feetLeft(battle, a)]).toEqual([30, 25]);
    walk(battle, a, [a.at, a.at - 1], 25, rolls());
    expect([conditionsOf(a), a.spent.feet, feetLeft(battle, a)]).toEqual([[], 10, 20]);
    const bound = held('5.1', 'magic');
    lay(bound, 'grappled', 'Grasp');
    expect(feetLeft(bound.battle, bound.a)).toBe(0);
  });

  it('is kept where it is by whatever roots it that it does not slip out of', () => {
    const at = held('5.1', 'all');
    lay(at, 'grappled', 'Grasp');
    lay(at, 'petrified', 'Gaze');
    expect(feetLeft(at.battle, at.a)).toBe(0);
    const grasped = held('5.1', 'all');
    lay(grasped, 'grappled', 'arcane-hand');
    expect(feetLeft(grasped.battle, grasped.a)).toBe(0);
  });
});

describe('the boons of a creature', () => {
  it('are those laid on it and those of its own that count now', () => {
    const { foe } = facing('5.2.1', 'berserker');
    foe.effects.push({ name: 'x', from: 'foe', boon: { ac: 1 } });
    expect(boonsOf(foe)).toEqual([{ ac: 1 }]);
    foe.hp = 1;
    expect(boonsOf(foe)).toEqual([{ ac: 1 }, { attacksWell: true, savesWell: true }]);
  });
});
