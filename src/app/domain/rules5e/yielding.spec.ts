import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { chanceToSave, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { doByHand, HAND_YIELD, handUsesOf } from '@axe/domain/rules5e/hand';
import { askSaves } from '@axe/domain/rules5e/harm';
import type { RulesEdition, SaveAsked } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const HUSH: SaveAsked = { save: 'wis', dc: 15, fail: { conditions: [{ is: 'charmed', until: 'minute' }] } };
const SEARED: SaveAsked = { save: 'dex', dc: 15, half: true, fail: { damage: [{ dice: '2d6', type: 'fire' }] } };

function fight(edition: RulesEdition = '5.2.1'): Battle {
  return battleOf(
    [
      ['me', dummy({ hp: 40 }), 5, 5],
      ['pal', dummy({ hp: 40 }), 6, 5],
      ['foe', dummy({ hp: 40 }), 9, 5],
    ],
    { edition }
  );
}

/** What one asked for a save by another comes to, that one answering what it is asked with the picks in turn. */
function asksOf(by: string, at: string, asked: SaveAsked, picks: readonly string[], edition: RulesEdition = '5.2.1') {
  const doing = (battle: Battle, draw: Parameters<typeof askSaves>[5]): Beat[] =>
    askSaves(battle, fighterIn(battle, by), [fighterIn(battle, at)], asked, { name: 'command', spell: true }, draw);
  return askedThrough(() => fight(edition), doing, rolls([20, 20], [6, 6], [6, 6]), picks);
}

function offered(battle: Battle, who: Fighter): string[] {
  return handUsesOf(battle, who)
    .filter(({ key }) => key === HAND_YIELD)
    .map(({ name }) => name);
}

describe('failing a save of one’s own accord, 5.2.1', () => {
  it('is asked of one whose own side asks a save for more than harm of it', () => {
    const { done, battle, asked } = asksOf('me', 'pal', HUSH, ['yields']);
    expect(asked.map(({ who, about }) => [who, about.is, about.who, about.ability])).toEqual([
      ['pal', 'yields', 'me', 'wis'],
    ]);
    expect(done[0]).toEqual({ is: 'yields', who: 'pal', name: 'command', ability: 'wis' });
    expect(hasCondition(fighterIn(battle, 'pal'), 'charmed')).toBe(true);
  });

  it('is rolled as any save is by one that would resist', () => {
    const { done, battle } = asksOf('me', 'pal', HUSH, []);
    expect(done[0]).toMatchObject({ is: 'save', who: 'pal', made: true });
    expect(hasCondition(fighterIn(battle, 'pal'), 'charmed')).toBe(false);
  });

  it('is asked neither for harm alone, nor by a foe, nor for a spell that is welcome, nor by the older rules', () => {
    expect(asksOf('me', 'pal', SEARED, []).asked).toEqual([]);
    expect(asksOf('foe', 'pal', HUSH, []).asked).toEqual([]);
    expect(asksOf('me', 'me', HUSH, []).asked).toEqual([]);
    expect(asksOf('me', 'pal', { ...HUSH, welcome: true }, []).asked).toEqual([]);
    expect(asksOf('me', 'pal', HUSH, [], '5.1').asked).toEqual([]);
  });

  it('is resisted by one left to itself', () => {
    const battle = fight();
    const saved = askSaves(
      battle,
      fighterIn(battle, 'me'),
      [fighterIn(battle, 'pal')],
      HUSH,
      { name: 'x' },
      rolls([20, 20])
    );
    expect(saved[0]).toMatchObject({ is: 'save', made: true });
  });
});

describe('letting every save fail until the next turn, 5.2.1', () => {
  it('is chosen in one’s own turn for nothing, and taken back the same way', () => {
    const battle = fight();
    const me = fighterIn(battle, 'me');
    battle.turn = 'me';
    const resisting = offered(battle, me);
    expect(doByHand(battle, me, { key: HAND_YIELD }, rolls())).toEqual([{ is: 'resists', who: 'me', not: true }]);
    expect([me.yields, me.spent.action, me.spent.bonus]).toEqual([true, undefined, undefined]);
    const yielding = offered(battle, me);
    expect(resisting).toHaveLength(1);
    expect(yielding).not.toEqual(resisting);
    expect(doByHand(battle, me, { key: HAND_YIELD }, rolls())).toEqual([{ is: 'resists', who: 'me', not: false }]);
    expect(me.yields).toBeUndefined();
  });

  it('fails a save with no roll, a foe’s too, and is asked nothing', () => {
    const battle = fight();
    const me = fighterIn(battle, 'me');
    me.yields = true;
    const { made, beat } = rollSave(battle, me, 'wis', 5, { name: 'fear', by: 'foe' }, rolls());
    expect([made, beat]).toEqual([false, { is: 'yields', who: 'me', name: 'fear', ability: 'wis' }]);
  });

  it('is counted on by its own side alone', () => {
    const battle = fight();
    const me = fighterIn(battle, 'me');
    const chance = (by: string) => chanceToSave(battle, me, 'wis', 11, { name: 'fear', by });
    me.yields = true;
    expect([chance('pal') === 0, chance('foe') > 0]).toEqual([true, true]);
    me.yields = undefined;
    expect(chance('pal')).toBeGreaterThan(0);
  });

  it('is over as its next turn begins', () => {
    const battle = fight();
    const me = fighterIn(battle, 'me');
    me.yields = true;
    beginTurn(battle, me, rolls());
    expect(me.yields).toBeUndefined();
  });

  it('is not known to the older rules', () => {
    const battle = fight('5.1');
    const me = fighterIn(battle, 'me');
    battle.turn = 'me';
    expect(offered(battle, me)).toEqual([]);
    expect(doByHand(battle, me, { key: HAND_YIELD }, rolls())).toBeNull();
    me.yields = true;
    expect(rollSave(battle, me, 'wis', 5, { name: 'fear', by: 'foe' }, rolls([20, 20])).made).toBe(true);
  });
});
