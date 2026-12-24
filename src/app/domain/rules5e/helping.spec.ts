import { checkOddsOf, rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, freshTurn } from '@axe/domain/rules5e/battle';
import { modeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { strike } from '@axe/domain/rules5e/blows';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { assist, helpedAtBy, isLentAHand, mayAssist, THIEVES_TOOLS } from '@axe/domain/rules5e/helping';
import type { AttackAction, Creature, CreatureTrait, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { checkWithTools } from '@axe/domain/rules5e/thieves-tools';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { doPlain } from '@axe/domain/rules5e/uses';
import { handDoes, offered } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const TOOLS = { name: 'Thieves’ Tools', text: '', does: 'thievesTools' } as const satisfies CreatureTrait;

function party(
  edition: RulesEdition,
  me: Partial<Creature> = {},
  friend: Partial<Creature> = {}
): { battle: Battle; me: Fighter; friend: Fighter; foe: Fighter } {
  const battle = battleOf(
    [
      ['me', dummy({ hp: 40, ...me }), 5, 5],
      ['friend', dummy({ hp: 40, ...friend }), 5, 7],
      ['foe', dummy({ hp: 200 }), 6, 6],
    ],
    { edition }
  );
  const [one, other, foe] = ['me', 'friend', 'foe'].map((id) => fighterIn(battle, id));
  return { battle, me: one, friend: other, foe };
}

const modeAt = (battle: Battle, by: string): string =>
  modeOfBlow(battle, fighterIn(battle, by), fighterIn(battle, 'foe'), { far: false, long: false });

describe.each(EDITIONS)('helping somebody strike an enemy, %s', (edition) => {
  it('gives the edge to the next of the others of its side to strike it, and to none after', () => {
    const { battle, me, friend, foe } = party(edition);
    doPlain(battle, me, 'help', 'action', rolls(), foe.id);
    expect([modeAt(battle, 'friend'), modeAt(battle, 'me')]).toEqual(['advantage', 'plain']);
    me.spent = freshTurn();
    handDoes(battle, me, 'Club', { targets: ['foe'] });
    expect(modeAt(battle, 'friend')).toBe('advantage');
    strike(battle, friend, friend.creature.actions![0] as AttackAction, foe, rolls());
    expect(modeAt(battle, 'friend')).toBe('plain');
  });

  it('is over as the turn of whoever helped comes round again', () => {
    const { battle, me, foe } = party(edition);
    doPlain(battle, me, 'help', 'action', rolls(), foe.id);
    beginTurn(battle, me, rolls());
    expect(modeAt(battle, 'friend')).toBe('plain');
  });
});

describe('what one may help somebody at a check with', () => {
  it('is what it is proficient in, by the newer rules', () => {
    const { battle, me } = party('5.2.1', { skills: { stealth: 4, arcana: 2 }, traits: [TOOLS] });
    expect(helpedAtBy(battle, me)).toEqual(['arcana', 'stealth', THIEVES_TOOLS]);
    expect(helpedAtBy(battle, fighterOf(battle, 'friend')!)).toEqual([]);
    expect(offered(battle, me, 'Assist').map(({ way }) => way)).toEqual(['arcana', 'stealth', THIEVES_TOOLS]);
  });

  it('is what anybody might try alone, by the older, a lock with thieves’ tools taking some skill', () => {
    const { battle, me } = party('5.1');
    expect(helpedAtBy(battle, me)).toEqual(['athletics', 'acrobatics', 'perception', 'investigation', 'medicine']);
    me.creature = { ...me.creature, traits: [TOOLS] };
    expect(helpedAtBy(battle, me)).toContain(THIEVES_TOOLS);
  });
});

describe.each(EDITIONS)('helping somebody at a check, %s', (edition) => {
  const versed = { skills: { athletics: 5, medicine: 3 } };

  it('makes the next it makes with that skill better, and none with another', () => {
    const { battle, me, friend } = party(edition, versed);
    const beats = handDoes(battle, me, 'Assist', { targets: ['friend'] }, rolls(), ({ way }) => way === 'athletics');
    expect(beats.length).toBeGreaterThan(0);
    const modeOf = (skill: string): string => checkOddsOf(battle, friend, { ability: 'str', skill }).mode;
    expect([modeOf('athletics'), modeOf('medicine')]).toEqual(['advantage', 'plain']);
    rollCheck(battle, friend, { ability: 'wis', skill: 'medicine' }, rolls());
    expect(modeOf('athletics')).toBe('advantage');
    expect(rollCheck(battle, friend, { ability: 'str', skill: 'athletics' }, rolls([3, 20], [15, 20])).total).toBe(15);
    expect(modeOf('athletics')).toBe('plain');
  });

  it('is over as the turn of whoever helped comes round again', () => {
    const { battle, me, friend } = party(edition, versed);
    assist(battle, me, friend, 'athletics', rolls());
    beginTurn(battle, me, rolls());
    expect(checkOddsOf(battle, friend, { ability: 'str', skill: 'athletics' }).mode).toBe('plain');
  });

  it('is for a friend near enough to be helped, and for what the helper knows alone', () => {
    const { battle, me, friend, foe } = party(edition, versed);
    expect([mayAssist(battle, me, friend), mayAssist(battle, me, me)]).toEqual([true, false]);
    expect(assist(battle, me, friend, 'arcana', rolls())).toEqual([]);
    friend.at = 5 + 12 * 20;
    expect(assist(battle, me, friend, 'athletics', rolls())).toEqual([]);
    const key = offered(battle, me, 'Assist')[0].key;
    expect(handUsesOf(battle, me).find((use) => use.key === key)?.isReady).toBe(false);
    expect(foe.effects).toEqual([]);
  });

  it('bears on what is done with thieves’ tools where it was with those', () => {
    const { battle, me, friend } = party(edition, { traits: [TOOLS] }, { traits: [TOOLS] });
    expect(checkOddsOf(battle, friend, checkWithTools(battle, friend)).mode).toBe('plain');
    assist(battle, me, friend, THIEVES_TOOLS, rolls());
    expect(checkOddsOf(battle, friend, checkWithTools(battle, friend)).mode).toBe('advantage');
    rollCheck(battle, friend, checkWithTools(battle, friend), rolls());
    expect(checkOddsOf(battle, friend, checkWithTools(battle, friend)).mode).toBe('plain');
  });

  it('is lent with no fight on by whoever stands beside one that knows how', () => {
    const { battle, me, friend } = party(edition, { traits: [TOOLS] }, { traits: [TOOLS] });
    battle.turn = '';
    expect(isLentAHand(battle, friend)).toBe(false);
    friend.at = me.at + 1;
    expect(isLentAHand(battle, friend)).toBe(true);
    expect(checkOddsOf(battle, friend, checkWithTools(battle, friend)).mode).toBe('advantage');
    me.creature = { ...me.creature, traits: [] };
    expect(isLentAHand(battle, friend)).toBe(false);
    me.creature = { ...me.creature, traits: [TOOLS] };
    battle.turn = 'friend';
    expect(isLentAHand(battle, friend)).toBe(false);
  });
});
