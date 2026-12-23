import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { doByHand, type HandOrder, handUsesOf } from '@axe/domain/rules5e/hand';
import { inflict } from '@axe/domain/rules5e/harm';
import { comeNear, HAND_POISE, POISED_MOVE, poisesOf } from '@axe/domain/rules5e/poising';
import type { Creature, CreatureAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { actionNamed, perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const CLUB = 'action/blow/Club';

/** A fight in which somebody of the party has got ready in its turn, a friend and a foe about, that turn being over. */
function ready(
  on: string,
  what: string,
  { me = dummy(), foe = dummy({ hp: 60 }), edition = '5.2.1', ...where }: Partial<Ready> = {}
): () => Battle {
  return () => {
    const battle = battleOf(
      [
        ['me', me, 5, 5],
        ['friend', dummy({ hp: 60 }), 12, 12],
        ['foe', foe, 9, 5],
      ],
      { edition }
    );
    battle.turn = 'me';
    const self = fighterIn(battle, 'me');
    const order: HandOrder = { key: `${HAND_POISE}/${on}/${what}`, ...where };
    if (!doByHand(battle, self, order, rolls())) throw new Error(`not ready for ${what}`);
    endTurn(battle, self, rolls());
    beginTurn(battle, fighterIn(battle, 'foe'), rolls());
    return kept(battle);
  };
}

interface Ready {
  readonly me: Creature;
  readonly foe: Creature;
  readonly at: number;
  readonly wall: HandOrder['wall'];
  readonly edition: RulesEdition;
}

/** The fight with what each is ready for written down and read again, as the board keeps it from one doing to the next. */
function kept(battle: Battle): Battle {
  for (const one of battle.fighters) {
    if (one.poised) one.poised = JSON.parse(JSON.stringify(one.poised)) as Fighter['poised'];
  }
  return battle;
}

const cell = (battle: Battle, col: number, row: number): number => row * battle.ground.grid.cols + col;
const walks =
  (...cols: number[]) =>
  (battle: Battle, draw: Draw): Beat[] => {
    const foe = fighterIn(battle, 'foe');
    return walk(battle, foe, [foe.at, ...cols.map((col) => cell(battle, col, 5))], 60, draw);
  };
const strikes =
  (who: string, target: string) =>
  (battle: Battle, draw: Draw): Beat[] => {
    const one = fighterIn(battle, who);
    return perform(battle, one, { as: 'action', action: actionNamed(one, 'Club')! }, { targets: [target] }, draw);
  };
const casts =
  (who: string, spell: string, target: string) =>
  (battle: Battle, draw: Draw): Beat[] => {
    const one = fighterIn(battle, who);
    const use = usesOf(battle, one, 'action').find(({ cast }) => cast?.spell.id === spell)!;
    return perform(battle, one, use, { targets: [target] }, draw);
  };
const blowsOf = (beats: readonly Beat[], who: string) =>
  beats.filter((beat) => beat.is === 'attack' && beat.who === who);

describe('getting ready to strike', () => {
  it('strikes a foe as it comes in reach, in the middle of its walk', () => {
    const { asked, done, battle } = askedThrough(ready('near', CLUB), walks(8, 7, 6), rolls([18, 20]), ['foe']);
    expect(asked[0]).toMatchObject({ who: 'me', about: { is: 'poised', who: 'foe', name: 'Club' } });
    expect(asked[0].options).toEqual([{ id: 'foe', name: 'Club', who: 'foe', reaction: true }]);
    expect(done.map(({ is }) => is).slice(0, 3)).toEqual(['walk', 'use', 'attack']);
    expect(blowsOf(done, 'me')).toHaveLength(1);
    expect(fighterIn(battle, 'me')).toMatchObject({ reacted: true, poised: undefined });
  });

  it('may let it by, and is asked no more while that foe stays near, but again as it comes back', () => {
    const within = askedThrough(ready('near', CLUB), walks(8, 7, 6, 6), rolls());
    expect(within.asked).toHaveLength(1);
    expect(fighterIn(within.battle, 'me').poised).toBeDefined();
    const back = askedThrough(ready('near', CLUB), walks(8, 7, 6, 7, 6), rolls(), ['-', '-', '-']);
    expect(back.asked.map(({ about }) => about.is)).toEqual(['poised', 'leaves', 'poised']);
  });

  it('is set off by a foe that attacks anybody, and not by a friend that does', () => {
    const near = { foe: dummy({ hp: 60, actions: [{ ...actionOf('Club'), reach: 60 }] }) };
    const make = () => {
      const battle = ready('attacks', CLUB, near)();
      fighterIn(battle, 'foe').at = cell(battle, 6, 5);
      return battle;
    };
    expect(askedThrough(make, strikes('foe', 'friend'), rolls(), ['foe']).asked).toHaveLength(1);
    expect(askedThrough(make, strikes('friend', 'foe'), rolls()).asked).toEqual([]);
  });

  it('comes to nothing where nobody is in reach of it, or it has no reaction left', () => {
    expect(askedThrough(ready('attacks', CLUB), strikes('foe', 'friend'), rolls()).asked).toEqual([]);
    const spent = () => {
      const battle = ready('near', CLUB)();
      fighterIn(battle, 'me').reacted = true;
      return battle;
    };
    expect(askedThrough(spent, walks(8, 7, 6), rolls()).asked).toEqual([]);
  });

  it('is not set off by a foe it walks up to in its own turn', () => {
    const make = () => {
      const battle = ready('near', CLUB)();
      battle.turn = 'me';
      return battle;
    };
    const walksUp = (battle: Battle, draw: Draw): Beat[] => {
      const me = fighterIn(battle, 'me');
      return walk(battle, me, [me.at, me.at + 1, me.at + 2, me.at + 3], 30, draw);
    };
    const { asked, battle } = askedThrough(make, walksUp, rolls());
    expect(asked).toEqual([]);
    expect(fighterIn(battle, 'me').poised?.near).toEqual(['foe']);
  });

  it('is set off by a foe that stood near unseen as it comes into sight', () => {
    const unseen = () => {
      const battle = ready('near', CLUB)();
      fighterIn(battle, 'foe').effects.push({ name: 'x', from: 'foe', condition: 'invisible' });
      return battle;
    };
    const appears = (battle: Battle, draw: Draw): Beat[] => {
      const beats = walks(8, 7, 6)(battle, draw);
      fighterIn(battle, 'foe').effects = [];
      return [...beats, ...comeNear(battle, draw)];
    };
    expect(askedThrough(unseen, walks(8, 7, 6), rolls()).asked).toEqual([]);
    expect(askedThrough(unseen, appears, rolls()).asked.map(({ about }) => about.is)).toEqual(['poised']);
  });

  it('is over as its next turn begins', () => {
    const battle = ready('near', CLUB)();
    beginTurn(battle, fighterIn(battle, 'me'), rolls());
    expect(fighterIn(battle, 'me').poised).toBeUndefined();
  });

  it('is done by one left to itself, which nobody asks', () => {
    const battle = ready('near', CLUB)();
    expect(blowsOf(walks(8, 7, 6)(battle, rolls([18, 20])), 'me')).toHaveLength(1);
  });

  it.each(EDITIONS)('offers one attack, and no attack of several blows by %s', (edition) => {
    const several: CreatureAction = {
      kind: 'multi',
      name: 'Multiattack',
      text: '',
      steps: [{ times: 2, of: ['Club'] }],
    };
    const me = dummy({ actions: [actionOf('Club'), several] });
    const battle = battleOf([['me', me, 5, 5]], { edition });
    battle.turn = 'me';
    const names = poisesOf(battle, fighterIn(battle, 'me')).map(({ name }) => name);
    expect(names.filter((name) => name === 'Club')).toHaveLength(1);
    expect(names).toEqual(expect.arrayContaining(['Grapple', 'Shove (Push)', 'Shove (Prone)', 'Dodge', 'Move']));
    expect(names).not.toContain('Multiattack');
    expect(names).not.toContain('Dash');
    const { done } = askedThrough(ready('near', CLUB, { me, edition }), walks(8, 7, 6), rolls([18, 20]), ['foe']);
    expect(blowsOf(done, 'me')).toHaveLength(1);
  });

  it('offers nothing done with a bonus action', () => {
    const tail = { ...actionOf('Club'), name: 'Tail' };
    const battle = battleOf([['me', dummy({ bonus: [tail] }), 5, 5]]);
    battle.turn = 'me';
    const me = fighterIn(battle, 'me');
    expect(handUsesOf(battle, me).map(({ name }) => name)).toContain('Tail');
    expect(poisesOf(battle, me).map(({ name }) => name)).not.toContain('Tail');
  });

  it('takes the action of the turn, and a reaction still to be had', () => {
    const battle = battleOf([['me', dummy(), 5, 5]]);
    const me = fighterIn(battle, 'me');
    battle.turn = 'me';
    const isOffered = () => handUsesOf(battle, me).find(({ key }) => key === HAND_POISE)?.isReady;
    const get = () => doByHand(battle, me, { key: `${HAND_POISE}/near/${CLUB}` }, rolls());
    expect(isOffered()).toBe(true);
    me.reacted = true;
    expect(isOffered()).toBe(false);
    expect(get()).toBeNull();
    me.reacted = undefined;
    expect(get()).toEqual([{ is: 'poise', who: 'me', on: 'near', name: 'Club' }]);
    expect(me.spent.action).toBe(true);
    expect(get()).toBeNull();
  });
});

describe('getting ready to move', () => {
  const at = 5 * 20 + 1;

  it('goes up to its speed toward where it meant to as a foe comes beside it', () => {
    const { asked, battle } = askedThrough(ready('near', POISED_MOVE, { at }), walks(8, 7, 6), rolls(), ['go']);
    expect(asked[0].options).toEqual([{ id: 'go', name: 'Move', reaction: true }]);
    expect(fighterIn(battle, 'me').at).toBe(at);
    expect(fighterIn(battle, 'foe').at).toBe(cell(battle, 6, 5));
  });

  it('is offered no cell farther than its speed takes it', () => {
    const battle = battleOf([['me', dummy(), 5, 5]]);
    battle.turn = 'me';
    const order = { key: `${HAND_POISE}/near/${POISED_MOVE}`, at: cell(battle, 15, 5) };
    expect(doByHand(battle, fighterIn(battle, 'me'), order, rolls())).toBeNull();
  });
});

describe('getting ready to cast', () => {
  const me = casterOf({ 'guiding-bolt': 1, fireball: 3 }, { hp: 60 });
  const BOLT = 'action/spell/guiding-bolt/1';

  it('spends the slot and holds the magic by concentrating, till it is let go', () => {
    const battle = ready('casts', BOLT, { me, foe: casterOf({ 'sacred-flame': 0 }) })();
    const self = fighterIn(battle, 'me');
    expect(self.used['slot:1']).toBe(1);
    expect(self.holding).toBe('guiding-bolt');
    const beats = casts('foe', 'sacred-flame', 'friend')(battle, rolls());
    expect(beats).toContainEqual(
      expect.objectContaining({ is: 'use', who: 'me', spell: 'guiding-bolt', uncast: true })
    );
    expect(self.used['slot:1']).toBe(1);
    expect(self.holding).toBeUndefined();
  });

  it('is lost with the concentration, or as the next turn begins', () => {
    const hurtOne = ready('casts', BOLT, { me })();
    const self = fighterIn(hurtOne, 'me');
    const harm = { damage: [{ dice: '30', type: 'fire' as const }] };
    inflict(hurtOne, fighterIn(hurtOne, 'foe'), self, harm, { name: 'x', by: 'foe' }, {}, rolls([1, 20]));
    expect(self.holding).toBeUndefined();
    expect(self.poised).toBeUndefined();
    const over = ready('casts', BOLT, { me })();
    const beats = beginTurn(over, fighterIn(over, 'me'), rolls());
    expect(beats).toContainEqual({ is: 'lose', who: 'me', spell: 'guiding-bolt' });
    expect(fighterIn(over, 'me').holding).toBeUndefined();
  });

  it('is of a spell cast with an action, and none cast with a bonus action', () => {
    const battle = battleOf([['me', casterOf({ 'healing-word': 1, 'cure-wounds': 1 }), 5, 5]]);
    battle.turn = 'me';
    const spells = poisesOf(battle, fighterIn(battle, 'me')).flatMap(({ key }) => /[a-z]+-[a-z]+/.exec(key)?.[0] ?? []);
    expect(new Set(spells)).toEqual(new Set(['cure-wounds']));
  });

  it('ends what it concentrated on before', () => {
    const battle = battleOf([['me', me, 5, 5]]);
    battle.turn = 'me';
    const self = fighterIn(battle, 'me');
    self.holding = 'bless';
    const beats = doByHand(battle, self, { key: `${HAND_POISE}/near/${BOLT}` }, rolls());
    expect(beats).toContainEqual({ is: 'lose', who: 'me', spell: 'bless' });
  });

  it('puts an area where whoever set it off stands', () => {
    const wide = ready('near', 'action/spell/fireball/3', { me, foe: dummy({ hp: 60 }) });
    const unseen = () => {
      const battle = wide();
      fighterIn(battle, 'me').poised!.near = [];
      return battle;
    };
    const { asked, done } = askedThrough(unseen, walks(8), rolls(), ['foe']);
    expect(asked[0].about.name).toBe('fireball');
    expect(done).toContainEqual(expect.objectContaining({ is: 'use', spell: 'fireball', aim: 5 * 20 + 8 }));
    expect(done).toContainEqual(expect.objectContaining({ is: 'hurt', who: 'foe', name: 'fireball' }));
  });

  it('is countered as it is cast, and not as it is let go', () => {
    const counters = casterOf({ counterspell: 3 }, { id: 'counters' });
    const battle = battleOf([
      ['me', casterOf({ fireball: 3 }, { hp: 60 }), 5, 5],
      ['foe', counters, 9, 5],
    ]);
    battle.turn = 'me';
    const self = fighterIn(battle, 'me');
    const beats = doByHand(battle, self, { key: `${HAND_POISE}/near/action/spell/fireball/3` }, rolls([1, 20]))!;
    expect(beats).toContainEqual(expect.objectContaining({ is: 'use', who: 'foe', spell: 'counterspell' }));
    expect(self.poised).toBeUndefined();
    expect(self.holding).toBeUndefined();
  });
});

describe('getting ready for a friend', () => {
  const beside = (on: string, what: string, me?: Creature) => () => {
    const battle = ready(on, what, me ? { me } : {})();
    fighterIn(battle, 'friend').at = cell(battle, 6, 5);
    fighterIn(battle, 'foe').at = cell(battle, 5, 6);
    return battle;
  };
  const falls = (battle: Battle, draw: Draw): Beat[] => {
    fighterIn(battle, 'friend').hp = 1;
    return perform(battle, fighterIn(battle, 'foe'), clubOf(battle), { targets: ['friend'] }, draw);
  };
  const clubOf = (battle: Battle) => ({
    as: 'action' as const,
    action: actionNamed(fighterIn(battle, 'foe'), 'Club')!,
  });

  it('strikes whom the friend attacks, once it has', () => {
    const { asked, done } = askedThrough(beside('friend', CLUB), strikes('friend', 'foe'), rolls([18, 20]), ['foe']);
    expect(asked[0]).toMatchObject({ who: 'me', about: { is: 'poised', who: 'friend', name: 'Club' } });
    expect(done.flatMap((beat) => (beat.is === 'attack' ? [beat.who] : []))).toEqual(['friend', 'me']);
  });

  it('offers whom the friend attacked before the rest, and strikes that one where it is left to itself', () => {
    const among = (): Battle => {
      const battle = battleOf([
        ['me', dummy(), 5, 5],
        ['friend', dummy(), 6, 5],
        ['foe-2', dummy({ hp: 60 }), 4, 5],
        ['foe', dummy({ hp: 60 }), 5, 6],
      ]);
      battle.turn = 'me';
      doByHand(battle, fighterIn(battle, 'me'), { key: `${HAND_POISE}/friend/${CLUB}` }, rolls());
      return battle;
    };
    const { asked } = askedThrough(among, strikes('friend', 'foe'), rolls([18, 20]), ['foe']);
    expect(asked[0].options.map(({ who }) => who)).toEqual(['foe', 'foe-2']);
    const alone = among();
    const beats = strikes('friend', 'foe')(alone, rolls([18, 20]));
    expect(beats.flatMap((beat) => (beat.is === 'attack' ? [[beat.who, beat.target]] : []))).toEqual([
      ['friend', 'foe'],
      ['me', 'foe'],
    ]);
  });

  it('is set off by no foe that attacks, nor by what it does itself', () => {
    const none = askedThrough(beside('friend', CLUB), strikes('foe', 'friend'), rolls());
    expect(none.asked).toEqual([]);
    expect(askedThrough(beside('friend', CLUB), strikes('me', 'foe'), rolls()).asked).toEqual([]);
  });

  it('sees to the friend as it goes down, though nobody needed it when that was got ready', () => {
    const { asked, done, battle } = askedThrough(
      beside('falls', 'action/plain/aid'),
      falls,
      rolls([18, 20], [6, 6], [18, 20]),
      ['friend']
    );
    expect(asked.map(({ about, options }) => [about.is, options.map(({ who }) => who)])).toContainEqual([
      'poised',
      ['friend'],
    ]);
    expect(done).toContainEqual(expect.objectContaining({ is: 'save', who: 'me', name: 'First Aid', made: true }));
    expect(fighterIn(battle, 'friend').steady).toBe(true);
  });

  it('heals the friend that goes down, whoever else is hurt', () => {
    const me = casterOf({ 'cure-wounds': 1 }, { hp: 60 });
    const { done, battle } = askedThrough(
      beside('falls', 'action/spell/cure-wounds/1', me),
      falls,
      rolls([18, 20], [6, 6]),
      ['friend']
    );
    expect(done).toContainEqual(expect.objectContaining({ is: 'use', who: 'me', spell: 'cure-wounds', uncast: true }));
    expect(fighterIn(battle, 'friend').hp).toBeGreaterThan(0);
  });
});

describe('what anybody may get ready to do', () => {
  it('is any action but those for the feet of its own turn', () => {
    const battle = battleOf([
      ['me', dummy(), 5, 5],
      ['foe', dummy(), 9, 5],
    ]);
    battle.turn = 'me';
    const plain = poisesOf(battle, fighterIn(battle, 'me')).flatMap(({ key }) =>
      key.startsWith('action/plain/') ? [key.split('/')[2]] : []
    );
    expect(new Set(plain)).toEqual(
      new Set(['dodge', 'hide', 'search', 'help', 'influence', 'aid', 'rouse', 'free', 'tend'])
    );
  });

  it('looks about with the reaction, for one that hid', () => {
    const { done, battle } = askedThrough(ready('near', 'action/plain/search'), walks(8, 7, 6), rolls(), ['me']);
    expect(done).toContainEqual(expect.objectContaining({ is: 'search', who: 'me' }));
    expect(fighterIn(battle, 'me').reacted).toBe(true);
  });
});

describe('getting ready to cast something put on a place', () => {
  const me = casterOf({ 'wall-of-fire': 4, 'dimension-door': 4, light: 0 }, { hp: 60 });
  const poiseOf = (battle: Battle, spell: string) =>
    poisesOf(battle, fighterIn(battle, 'me')).find(({ key }) => key.startsWith(`action/spell/${spell}/`))!;
  const fight = (): Battle => {
    const battle = battleOf([
      ['me', me, 5, 5],
      ['foe', dummy(), 9, 5],
    ]);
    battle.turn = 'me';
    return battle;
  };

  it('asks where beforehand, and is not got ready without', () => {
    const battle = fight();
    expect(['wall-of-fire', 'dimension-door'].map((spell) => poiseOf(battle, spell).asks)).toEqual(['wall', 'place']);
    const key = `${HAND_POISE}/near/${poiseOf(battle, 'dimension-door').key}`;
    expect(doByHand(battle, fighterIn(battle, 'me'), { key }, rolls())).toBeNull();
    expect(doByHand(battle, fighterIn(battle, 'me'), { key, at: cell(battle, 9, 5) }, rolls())).toBeNull();
    expect(fighterIn(battle, 'me').used).toEqual({});
  });

  it('takes its caster to the cell it chose, with the slot spent as it was got ready', () => {
    const at = 5 * 20 + 1;
    const what = poiseOf(fight(), 'dimension-door').key;
    const { battle } = askedThrough(ready('near', what, { me, at }), walks(8, 7, 6), rolls(), ['me']);
    expect(fighterIn(battle, 'me')).toMatchObject({ at, reacted: true });
    expect(fighterIn(battle, 'me').used['slot:4']).toBe(1);
  });

  it('puts up the wall that was laid out, and goes on concentrating on it', () => {
    const wall = { points: [2 * 20 + 8, 8 * 20 + 8] };
    const { key: what } = poiseOf(fight(), 'wall-of-fire');
    const { battle } = askedThrough(ready('near', what, { me, wall }), walks(8, 7, 6), rolls(), ['me']);
    expect(battle.standing.map(({ spell }) => spell)).toEqual(['wall-of-fire']);
    expect(fighterIn(battle, 'me').holding).toBe('wall-of-fire');
  });
});

function actionOf(name: string) {
  const found = dummy().actions!.find((one) => one.name === name);
  if (found?.kind !== 'attack') throw new Error(`no ${name}`);
  return found;
}
