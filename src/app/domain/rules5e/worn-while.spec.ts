import { seeToAfter } from '@axe/domain/rules5e/aftermath';
import { askingWith } from '@axe/domain/rules5e/asking';
import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { HAND_DISMISS, handUsesOf } from '@axe/domain/rules5e/hand';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { strikeInPassing, watchersOf } from '@axe/domain/rules5e/walking';
import { handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, rolls } from '@axe/testing/rules5e-fights';

/** Somebody with one magic thing on, with a foe beside them, as their turn has begun. */
function wearing(
  id: string,
  edition: RulesEdition = '5.2.1',
  bare: Creature = heroOf('wizard', 5, edition)
): { battle: Battle; me: Fighter; foe: Fighter } {
  const me = withGear(bare, [id], edition);
  const battle = battleOf(
    [
      ['me', me, 4, 5],
      ['foe', dummy({ hp: 300 }), 5, 5],
    ],
    { edition }
  );
  battle.turn = 'me';
  return { battle, me: battle.fighters[0], foe: battle.fighters[1] };
}

const ending = (battle: Battle, me: Fighter, name: string) =>
  handUsesOf(battle, me).filter(({ key }) => key === `${HAND_DISMISS}/${name}`);
const isOn = (me: Fighter, name: string): boolean => me.effects.some((one) => one.name === name);

describe('what something worn does for a while', () => {
  it.each([
    ['ring-of-invisibility', '5.1', 'bonus', false],
    ['ring-of-invisibility', '5.2.1', 'bonus', false],
    ['wings-of-flying', '5.1', 'action', false],
    ['wings-of-flying', '5.2.1', 'action', false],
    ['boots-of-speed', '5.2.1', 'bonus', false],
    ['cloak-of-invisibility', '5.2.1', 'action', true],
  ] as const)('is over early as whoever wears a %s would have it, by %s', (id, edition, as, isFree) => {
    const { battle, me } = wearing(id, edition);
    expect(ending(battle, me, id)).toEqual([]);

    handDoes(battle, me, id);
    expect(isOn(me, id)).toBe(true);
    me.spent = freshTurn();
    expect(offered(battle, me, id).filter(({ sort }) => sort !== 'dismiss')).toEqual([]);
    expect(ending(battle, me, id)).toEqual([expect.objectContaining({ as, isFree, isReady: true })]);
    if (!isFree) {
      me.spent[as] = true;
      expect(ending(battle, me, id)).toEqual([expect.objectContaining({ isReady: false })]);
      me.spent = freshTurn();
    }

    const beats = handDoes(battle, me, id, {}, rolls(), ({ sort }) => sort === 'dismiss');
    expect(beats[0]).toEqual({ is: 'dismisses', who: 'me', spell: id });
    expect([isOn(me, id), hasCondition(me, 'invisible')]).toEqual([false, false]);
    expect([!!me.spent.action, !!me.spent.bonus]).toEqual([as === 'action' && !isFree, as === 'bonus']);
  });

  it('is ended with no fight on as well', () => {
    const { battle, me } = wearing('wings-of-flying');
    const [on] = asideUsesOf(battle, me).filter(({ name }) => name === 'wings-of-flying');
    doAside(battle, me, { key: on.key }, rolls());
    const [off] = asideUsesOf(battle, me).filter(({ name }) => name === 'wings-of-flying');
    expect(off.sort).toBe('dismiss');
    doAside(battle, me, { key: off.key }, rolls());
    expect(isOn(me, 'wings-of-flying')).toBe(false);
  });

  it('has whoever wings hold up fall as they are gone', () => {
    const { battle, me } = wearing('wings-of-flying');
    handDoes(battle, me, 'wings-of-flying');
    Object.assign(me, { up: 40, spent: freshTurn() });
    const beats = handDoes(battle, me, 'wings-of-flying', {}, rolls(), ({ sort }) => sort === 'dismiss');
    expect(beats).toContainEqual({ is: 'fall', who: 'me', feet: 40 });
    expect(me.up).toBeUndefined();
  });

  it('is the flight of the winged boots by the older rules, begun and ended on the ground at nothing', () => {
    const { battle, me } = wearing('winged-boots', '5.1');
    handDoes(battle, me, 'winged-boots');
    expect([!!me.spent.action, !!me.spent.bonus, isOn(me, 'winged-boots')]).toEqual([false, false, true]);
    me.up = 20;
    expect(ending(battle, me, 'winged-boots')).toEqual([]);
    me.up = undefined;
    expect(ending(battle, me, 'winged-boots')).toEqual([expect.objectContaining({ isFree: true, isReady: true })]);
    const newer = wearing('winged-boots');
    handDoes(newer.battle, newer.me, 'winged-boots');
    expect([newer.me.spent.action, ending(newer.battle, newer.me, 'winged-boots')]).toEqual([true, []]);
  });

  it('is that as fast as they walk, a minute after another out of the hours of it, and over in the air with those', () => {
    const quick = { ...heroOf('wizard', 5, '5.1'), speed: { walk: 45 } };
    const { battle, me } = wearing('winged-boots', '5.1', quick);
    handDoes(battle, me, 'winged-boots');
    expect(me.effects.find(({ name }) => name === 'winged-boots')?.boon?.fly).toBe(45);
    const pass = (rounds: number): void => {
      for (let round = 0; round < rounds; round++) {
        battle.round++;
        endTurn(battle, me, rolls());
        beginTurn(battle, me, rolls());
      }
    };
    pass(11);
    expect(me.used['winged-boots']).toBe(2);
    me.effects.find(({ name }) => name === 'winged-boots')!.turns = 1;
    me.up = 60;
    pass(1);
    expect(me.used['winged-boots']).toBe(240);
    expect(offered(battle, me, 'winged-boots')).toEqual([
      expect.objectContaining({ isReady: false, left: 0, byMinutes: true }),
    ]);
  });

  it('is ended by itself, with what else goes on for them left as it is', () => {
    const { battle, me } = wearing('boots-of-speed');
    me.creature = withGear(heroOf('wizard', 5), ['boots-of-speed', 'wings-of-flying'], '5.2.1');
    handDoes(battle, me, 'wings-of-flying');
    expect(ending(battle, me, 'boots-of-speed')).toEqual([]);
    handDoes(battle, me, 'boots-of-speed');
    me.spent = freshTurn();
    handDoes(battle, me, 'boots-of-speed', {}, rolls(), ({ sort }) => sort === 'dismiss');
    expect([isOn(me, 'boots-of-speed'), isOn(me, 'wings-of-flying')]).toEqual([false, true]);
  });

  it('is ended by one left to itself as a fight is won, where it takes the minutes there are of it', () => {
    const won = (id: string, isByItself: boolean, up = 0): string[] => {
      const { battle, me, foe } = wearing(id, '5.1');
      handDoes(battle, me, id);
      Object.assign(foe, { hp: 0, dead: true });
      if (up) me.up = up;
      battle.asking = askingWith(() => isByItself, []);
      const { beats } = seeToAfter(battle, rolls());
      expect(beats.some(({ is }) => is === 'dismisses')).toBe(!isOn(me, id));
      return isOn(me, id) ? [id] : [];
    };
    expect([won('boots-of-speed', true), won('boots-of-speed', false)]).toEqual([[], ['boots-of-speed']]);
    expect([won('winged-boots', true), won('winged-boots', true, 20)]).toEqual([[], ['winged-boots']]);
    expect(won('ring-of-invisibility', true)).toEqual(['ring-of-invisibility']);
  });

  it('leaves nothing on one of the winged boots that has its feet on the ground as it is over', () => {
    const { battle, me } = wearing('winged-boots');
    handDoes(battle, me, 'winged-boots');
    me.effects.find(({ name }) => name === 'winged-boots')!.turns = 1;
    endTurn(battle, me, rolls());
    beginTurn(battle, me, rolls());
    endTurn(battle, me, rolls());
    expect(isOn(me, 'winged-boots')).toBe(false);
  });

  it('lets one of the winged boots down thirty feet a round as it is over in the air', () => {
    const { battle, me } = wearing('winged-boots');
    handDoes(battle, me, 'winged-boots');
    me.up = 70;
    const [flight] = me.effects.filter(({ name }) => name === 'winged-boots');
    flight.turns = 1;
    const highs: number[] = [];
    for (let round = 0; round < 4; round++) {
      battle.round++;
      beginTurn(battle, me, rolls());
      endTurn(battle, me, rolls());
      highs.push(me.up ?? 0);
    }
    expect([highs, me.hp, hasCondition(me, 'prone')]).toEqual([[70, 40, 10, 0], me.maxHp, false]);
    expect(isOn(me, 'winged-boots')).toBe(false);
  });

  it('has those a wearer of boots of speed goes past strike at them the worse', () => {
    const strikes = (isOnNow: boolean): number => {
      const { battle, me, foe } = wearing('boots-of-speed');
      if (isOnNow) handDoes(battle, me, 'boots-of-speed');
      me.reacted = true;
      foe.creature = { ...foe.creature, actions: [CLAW] };
      const drawn = watchersOf(battle, me);
      const beats = strikeInPassing(battle, me, drawn, rolls([18, 20], [2, 20], [4, 8]));
      return beats.filter((beat) => beat.is === 'attack' && beat.hit).length;
    };
    expect([strikes(false), strikes(true)]).toEqual([1, 0]);
  });
});

const CLAW = {
  kind: 'attack' as const,
  name: 'Claw',
  text: '',
  to: 'melee' as const,
  bonus: 5,
  reach: 5,
  hit: { damage: [{ dice: '1d8', type: 'slashing' as const }] },
};
