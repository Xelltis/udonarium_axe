import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { flies } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { isCharmedBy, isCowed, isProofAgainst, speedOf } from '@axe/domain/rules5e/conditions';
import { bring, grant } from '@axe/domain/rules5e/harm';
import { worthOfOwnGift } from '@axe/domain/rules5e/own-gifts';
import type { RulesEdition, SmallAction } from '@axe/domain/rules5e/rules-data';
import { endTurn } from '@axe/domain/rules5e/turn-bounds';
import { type Faced, facing, handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const CHARM = 'Countercharm';

/** A paladin between a foe and a friend, and one more of its own fifteen feet off. */
function guarded(level: number, edition: RulesEdition): Faced & { far: Fighter } {
  const battle = battleOf(
    [
      ['me', heroOf('paladin', level, edition), 5, 5],
      ['foe', dummy({ hp: 200 }), 6, 5],
      ['friend', dummy(), 4, 5],
      ['far', dummy(), 8, 5],
    ],
    { edition, ground: openGround(20, 20) }
  );
  const [me, foe, friend, far] = ['me', 'foe', 'friend', 'far'].map((id) => fighterIn(battle, id));
  return { battle, me, foe, friend, far };
}

const lay = (battle: Battle, on: Fighter, is: 'charmed' | 'frightened' | 'paralyzed' | 'unconscious'): void => {
  bring(battle, on, { is }, { name: 'spell', by: 'foe' });
};

describe('the auras of a paladin', () => {
  it.each(EDITIONS)('keep it and those within ten feet from being charmed and frightened, in %s', (edition) => {
    const { battle, me, friend, far } = guarded(10, edition);
    const proof = (condition: 'charmed' | 'frightened') =>
      [me, friend, far].map((one) => isProofAgainst(battle, one, condition, 'foe'));
    expect(proof('charmed')).toEqual([true, true, false]);
    expect(proof('frightened')).toEqual([true, true, false]);
    const wide = guarded(18, edition);
    expect(isProofAgainst(wide.battle, wide.far, 'charmed', 'foe')).toBe(true);
    const young = guarded(6, edition);
    expect(isProofAgainst(young.battle, young.me, 'charmed', 'foe')).toBe(false);
  });

  it.each(EDITIONS)(
    'keep what charms and frightens one already from doing anything while it stands there, in %s',
    (edition) => {
      const { battle, foe, friend, far } = guarded(10, edition);
      for (const is of ['charmed', 'frightened'] as const) lay(battle, far, is);
      expect([isCharmedBy(battle, far, foe), isCowed(battle, far)]).toEqual([true, true]);
      far.at = friend.at + 20;
      expect([isCharmedBy(battle, far, foe), isCowed(battle, far)]).toEqual([false, false]);
      far.at = friend.at + 60;
      expect([isCharmedBy(battle, far, foe), isCowed(battle, far)]).toEqual([true, true]);
    }
  );

  it('go on while a paladin of the older rules is conscious, and of the newer while it can act', () => {
    for (const edition of EDITIONS) {
      const { battle, me, friend } = guarded(10, edition);
      const counts = (): boolean[] => [
        isProofAgainst(battle, friend, 'charmed', 'foe'),
        isProofAgainst(battle, friend, 'frightened', 'foe'),
        saveOddsOf(battle, friend, 'wis', { name: 'x', by: 'foe' }).bonus > 0,
      ];
      expect(counts()).toEqual([true, true, true]);
      lay(battle, me, 'paralyzed');
      expect(counts(), edition).toEqual(edition === '5.1' ? [true, true, true] : [false, false, false]);
      lay(battle, me, 'unconscious');
      expect(counts()).toEqual([false, false, false]);
    }
  });
});

describe('a bard’s performance against charms, by the older rules', () => {
  const saves = (battle: Battle, one: Fighter, brings: 'charmed' | 'frightened' | 'blinded' = 'charmed') =>
    saveOddsOf(battle, one, 'wis', { name: 'x', by: 'foe', brings: [brings] }).mode;
  const performing = (): Faced => {
    const at = facing(heroOf('bard', 6, '5.1'), '5.1');
    handDoes(at.battle, at.me, CHARM);
    return at;
  };

  it('has it and its friends that hear it save the better, till the end of its next turn', () => {
    const { battle, me, foe, friend } = performing();
    expect(me.spent.action).toBe(true);
    expect([me, friend, foe].map((one) => saves(battle, one))).toEqual(['advantage', 'advantage', 'plain']);
    expect([saves(battle, friend, 'frightened'), saves(battle, friend, 'blinded')]).toEqual(['advantage', 'plain']);
    lay(battle, friend, 'charmed');
    bring(battle, friend, { is: 'deafened' }, { name: 'spell', by: 'foe' });
    expect(saves(battle, friend)).toBe('plain');
    endTurn(battle, me, rolls());
    expect(saves(battle, me, 'frightened')).toBe('advantage');
    battle.turn = me.id;
    endTurn(battle, me, rolls());
    expect(saves(battle, me, 'frightened')).toBe('plain');
  });

  it('reaches thirty feet and no further', () => {
    const { battle, me, friend } = performing();
    friend.at = me.at + 6;
    expect(saves(battle, friend)).toBe('advantage');
    friend.at = me.at + 7;
    expect(saves(battle, friend)).toBe('plain');
  });

  it('ends as the bard is incapacitated, cannot speak, or likes', () => {
    const incapable = performing();
    lay(incapable.battle, incapable.me, 'paralyzed');
    expect(saves(incapable.battle, incapable.friend)).toBe('plain');
    const hushed = performing();
    grant(hushed.battle, hushed.me, { noSpells: 'verbal' }, { name: 'silence', by: 'foe' }, rolls());
    expect(saves(hushed.battle, hushed.friend)).toBe('plain');
    const done = performing();
    expect(offered(facing(heroOf('bard', 6, '5.1'), '5.1').battle, done.me, CHARM).length).toBeGreaterThan(0);
    handDoes(done.battle, done.me, 'End Countercharm');
    expect(saves(done.battle, done.friend)).toBe('plain');
    expect(done.me.spent.bonus).toBeFalsy();
    expect(offered(done.battle, done.me, 'End Countercharm').some(({ isReady }) => isReady)).toBe(false);
  });

  it('is worth it to one left to itself only against those that charm or frighten, with friends to hear it', () => {
    const performance = heroOf('bard', 6, '5.1').actions?.find(({ name }) => name === CHARM) as SmallAction;
    const worth = (foe: string, near = true): number | undefined => {
      const { battle, me, friend } = facing(heroOf('bard', 6, '5.1'), '5.1', rulesShelf('5.1').monster(foe));
      if (!near) friend.at = 399;
      return worthOfOwnGift(battle, me, performance);
    };
    expect(worth('goblin')).toBe(0);
    expect(worth('vampire')).toBeGreaterThan(0);
    expect(worth('vampire', false)).toBe(0);
  });
});

describe('the wings of a dragonborn, by the newer rules', () => {
  it('fly as fast as it walks till it is incapacitated or folds them', () => {
    const { battle, me } = facing(heroOf('paladin', 5));
    expect(offered(battle, me, 'Retract Wings').some(({ isReady }) => isReady)).toBe(false);
    handDoes(battle, me, 'Draconic Flight');
    expect([flies(me), speedOf(battle, me, 'fly')]).toEqual([true, me.creature.speed.walk]);
    me.creature = { ...me.creature, speed: { walk: 40 } };
    expect(speedOf(battle, me, 'fly')).toBe(40);
    handDoes(battle, me, 'Retract Wings');
    expect(flies(me)).toBe(false);
    const stunned = facing(heroOf('paladin', 5));
    handDoes(stunned.battle, stunned.me, 'Draconic Flight');
    lay(stunned.battle, stunned.me, 'paralyzed');
    expect(flies(stunned.me)).toBe(false);
  });
});
