import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { modeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { type Aim, isMagical, scaled, strike, type Use } from '@axe/domain/rules5e/blows';
import { bestPlan, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import {
  armourOf,
  checkModeOf,
  dropEffects,
  feetLeft,
  passivePerceptionOf,
  stopHolding,
} from '@axe/domain/rules5e/conditions';
import { ARMOURED } from '@axe/domain/rules5e/gear-kit';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { grant } from '@axe/domain/rules5e/harm';
import { emptyArms } from '@axe/domain/rules5e/imbued';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type {
  AttackAction,
  Creature,
  DamageKind,
  HitEffect,
  RulesEdition,
  SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { search } from '@axe/domain/rules5e/searching';
import { seesPastIllusions } from '@axe/domain/rules5e/sensing';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { tieIdOf } from '@axe/domain/rules5e/struck-things';
import { shield } from '@axe/domain/rules5e/temp-hp';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { does, HIT, met, ONE, TWENTY } from '@axe/testing/rules5e-met';

const EDITIONS = ['5.1', '5.2.1'] as const;

/** A blow struck from near for so much of a kind. */
function blow(name: string, type: DamageKind, amount: number): AttackAction {
  const hit = { damage: [{ dice: `${amount}`, type }] };
  return { kind: 'attack', name, text: '', to: 'melee', bonus: 4, reach: 5, hit };
}

/** A blow one strikes, by its name. */
const blowOf = ({ creature }: Fighter, name: string): AttackAction =>
  creature.actions!.find((one): one is AttackAction => one.kind === 'attack' && one.name === name)!;

/** Has one strike another with a blow of its, which hits but for the face told. */
function strikeBy(battle: Battle, who: Fighter, at: Fighter, name: string, ...dice: (readonly [number, number])[]) {
  return strike(battle, who, blowOf(who, name), at, dice.length > 0 ? rolls(...dice) : rolls(HIT));
}

/** A fight of one who casts some spells with a foe next to it and a friend out of the way. */
function fight(
  edition: RulesEdition,
  spells: Readonly<Record<string, number>>,
  {
    me = {},
    foe = {},
    friend = {},
  }: { me?: Partial<Creature>; foe?: Partial<Creature>; friend?: Partial<Creature> } = {}
) {
  const battle = battleOf(
    [
      ['me', casterOf(spells, { hp: 100, ...me }), 5, 5],
      ['foe', dummy({ hp: 200, ac: 12, ...foe }), 7, 5],
      ['friend', dummy({ hp: 100, ...friend }), 5, 6],
    ],
    { edition }
  );
  for (const one of battle.fighters) one.stirred = true;
  const [one, enemy, ally] = ['me', 'foe', 'friend'].map((id) => fighterIn(battle, id));
  return { battle, me: one, foe: enemy, friend: ally };
}

/** What a hand calls a spell of a name that may be done right now, the first way there is. */
const keyBy = (battle: Battle, who: Fighter, id: string): string =>
  handUsesOf(battle, who).find(({ name, isReady }) => name === id && isReady)!.key;

/** What one may cast of a name, out of a slot of a level where it is told. */
function castOf(battle: Battle, who: Fighter, id: string, slot?: number, way?: string): Use | undefined {
  const uses = (['action', 'bonus'] as const).flatMap((as) => usesOf(battle, who, as));
  return uses.find(
    ({ cast }) => cast?.spell.id === id && (slot === undefined || cast.level === slot) && (!way || cast.way === way)
  );
}

/** Has one cast a spell anew, whatever it did before on its turn. */
function cast(battle: Battle, who: Fighter, id: string, aim: Aim, draw: Draw = rolls(), slot?: number): Beat[] {
  who.spent = freshTurn();
  const use = castOf(battle, who, id, slot);
  if (!use) throw new Error(`no ${id}`);
  return perform(battle, who, use, aim, draw);
}

describe.each(EDITIONS)('an arrow of acid by %s', (edition) => {
  const FOURS = Array.from({ length: 6 }, () => [4, 4] as const);

  it('splashes one it misses for half of the damage at once, and with none later', () => {
    const { battle, me, foe } = fight(edition, { 'acid-arrow': 2 });
    expect(dealtTo(cast(battle, me, 'acid-arrow', { targets: ['foe'] }, rolls(ONE, ...FOURS)), 'foe')).toEqual({
      acid: 8,
    });
    expect(foe.effects).toEqual([]);
  });

  it('deals a die more at once and a die more later for each level of slot above its own', () => {
    for (const [slot, now, later] of [
      [2, 16, 8],
      [4, 24, 16],
    ] as const) {
      const { battle, me, foe } = fight(edition, { 'acid-arrow': slot });
      const beats = cast(battle, me, 'acid-arrow', { targets: ['foe'] }, rolls(HIT, ...FOURS));
      expect(dealtTo(beats, 'foe')).toEqual({ acid: now });
      battle.turn = 'foe';
      expect(dealtTo(endTurn(battle, foe, rolls(...FOURS)), 'foe')).toEqual({ acid: later });
    }
  });

  it('splashes the webs it misses as well', () => {
    const at = met(edition, 'giant-spider', {}, { friend: casterOf({ 'acid-arrow': 2 }) });
    does(at, 'Web', edition === '5.1' ? HIT : ONE);
    const web = tieIdOf('a', at.a.effects[0]);
    const beats = cast(at.battle, at.friend, 'acid-arrow', { targets: [web] }, rolls(ONE, ...FOURS));
    expect(beats.filter(({ is }) => is === 'struck')).toMatchObject([{ parts: [{ type: 'acid', amount: 8 }] }]);
  });
});

describe.each(EDITIONS)('aid by %s', (edition) => {
  it('gives five hit points more for each level of slot above its own, and takes them back as it ends', () => {
    for (const [slot, more] of [
      [2, 5],
      [3, 10],
      [5, 20],
    ] as const) {
      const { battle, me, friend } = fight(edition, { aid: slot });
      friend.hp = 40;
      cast(battle, me, 'aid', { targets: ['me', 'friend'] });
      expect([friend.hp, friend.maxHp, me.maxHp]).toEqual([40 + more, 100 + more, 100 + more]);
      dropEffects(friend, ({ name }) => name === 'aid');
      expect([friend.hp, friend.maxHp]).toEqual([40 + more, 100]);
    }
  });
});

describe.each(EDITIONS)('a weapon made magic by a spell by %s', (edition) => {
  const SWORD: AttackAction = { ...blow('Longsword', 'slashing', 8), bonus: 5 };
  const BOW: AttackAction = { ...blow('Longbow', 'piercing', 6), to: 'ranged', range: [150, 600], bonus: 5 };
  const armed = { actions: [SWORD, BOW, blow('Unarmed Strike', 'bludgeoning', 1)] };

  /** What a friend whose weapon was made magic out of a slot deals with each of its weapons, and hits by. */
  function struck(
    slot: number,
    name = 'Longsword'
  ): { bonus: number; dealt: Record<string, number>; magical: boolean } {
    const { battle, me, friend, foe } = fight(edition, { 'magic-weapon': slot }, { friend: armed });
    cast(battle, me, 'magic-weapon', { targets: ['friend'] });
    const beats = strikeBy(battle, friend, foe, name);
    const roll = beats.flatMap((beat) => (beat.is === 'attack' ? [beat.roll.bonus] : []));
    return { bonus: roll[0], dealt: dealtTo(beats, 'foe'), magical: isMagical(friend, blowOf(friend, name)) };
  }

  it('hits and harms the better by one, and by two or three out of a higher slot', () => {
    const plus = edition === '5.1' ? [1, 1, 2, 2, 3, 3] : [1, 2, 2, 2, 3, 3];
    expect([2, 3, 4, 5, 6, 7].map((slot) => struck(slot))).toEqual(
      plus.map((more) => ({ bonus: 5 + more, dealt: { slashing: 8 + more }, magical: true }))
    );
  });

  it('is that one alone of those there are, and no blow without it', () => {
    expect(struck(2, 'Longbow')).toEqual({ bonus: 5, dealt: { piercing: 6 }, magical: false });
    expect(struck(2, 'Unarmed Strike')).toEqual({ bonus: 4, dealt: { bludgeoning: 1 }, magical: false });
  });

  it('is the one its caster picks', () => {
    const { battle, asked } = askedThrough(
      () => fight(edition, { 'magic-weapon': 2 }, { friend: armed }).battle,
      (now, draw) => cast(now, fighterIn(now, 'me'), 'magic-weapon', { targets: ['friend'] }, draw),
      rolls(),
      ['Longbow']
    );
    expect(asked.map(({ about, who, options }) => [about.is, who, ...options.map(({ id }) => id)])).toEqual([
      ['wields', 'me', 'Longsword', 'Longbow'],
    ]);
    expect(fighterIn(battle, 'friend').effects.map(({ boon }) => boon?.arms?.weapon)).toEqual(['Longbow']);
  });

  it('is to have no magic in it, and is not cast on one who holds no such weapon', () => {
    const magic = { actions: [{ ...SWORD, magical: true }, blow('Unarmed Strike', 'bludgeoning', 1)] };
    const { battle, me } = fight(edition, { 'magic-weapon': 2 }, { friend: magic, foe: armed });
    const [use] = handUsesOf(battle, me).filter(({ name }) => name === 'magic-weapon');
    expect(prospectsOf(battle, me, use.key, handReach(battle, me)).map(({ who }) => who)).toEqual(['me']);
  });

  it('stays magic as whoever holds it throws it or has it pulled out of its hands', () => {
    const spear = {
      actions: [{ ...blow('Spear', 'piercing', 5), to: 'either' as const, range: [20, 60] as [number, number] }],
    };
    const { battle, me, friend, foe } = fight(edition, { 'magic-weapon': 2 }, { friend: spear });
    cast(battle, me, 'magic-weapon', { targets: ['friend'] });
    foe.at += 2;
    expect(dealtTo(strikeBy(battle, friend, foe, 'Spear'), 'foe')).toEqual({ piercing: 6 });
    emptyArms(friend, 'Spear');
    expect(friend.effects).toHaveLength(1);
  });
});

describe('a mark that goes on to another', () => {
  const MARKS = [
    ['5.1', 'hunters-mark'],
    ['5.2.1', 'hunters-mark'],
    ['5.2.1', 'hex'],
  ] as const;

  /** One who has marked the first of two foes, on its turn, with a club to strike it with. */
  function marked(edition: RulesEdition, id: string, slot = 1, way?: string) {
    const other = dummy({ hp: 200, ac: 5 });
    const battle = battleOf(
      [
        ['me', casterOf({ [id]: slot }, { hp: 100, actions: [...casterOf({ [id]: slot }).actions!] }), 5, 5],
        ['foe', dummy({ hp: 5, ac: 5 }), 6, 5],
        ['foe2', other, 4, 5],
      ],
      { edition }
    );
    for (const one of battle.fighters) one.stirred = true;
    const [me, foe, foe2] = ['me', 'foe', 'foe2'].map((name) => fighterIn(battle, name));
    me.spent = freshTurn();
    const beats = perform(battle, me, castOf(battle, me, id, slot, way)!, { targets: ['foe'] }, rolls());
    return { battle, me, foe, foe2, beats };
  }

  const isOn = ({ effects }: Fighter, id: string): boolean => effects.some(({ name }) => name === id);
  const again = (battle: Battle, me: Fighter, id: string): Use | undefined =>
    usesOf(battle, me, 'bonus').find(({ cast, standing }) => standing !== undefined && cast?.spell.id === id);
  /** Strikes somebody down and has what comes of it settle. */
  function slay(battle: Battle, me: Fighter, foe: Fighter): void {
    foe.hp = 1;
    const use = usesOf(battle, me, 'action').find(({ action }) => action.name === 'Club')!;
    perform(battle, me, use, { targets: [foe.id] }, rolls(HIT));
  }

  it.each(MARKS)('is moved with a bonus action once the one marked is at 0, and no slot (%s %s)', (edition, id) => {
    const { battle, me, foe, foe2 } = marked(edition, id);
    expect(again(battle, me, id)).toBeUndefined();
    const left = battle.standing[0].turns;
    battle.turn = 'foe2';
    slay(battle, me, foe);
    battle.round += 1;
    battle.turn = 'me';
    me.spent = freshTurn();
    const slots = me.used['slot:1'];
    const use = again(battle, me, id)!;
    expect(prospectsOf(battle, me, keyBy(battle, me, id), handReach(battle, me)).map(({ who }) => who)).toEqual([
      'foe2',
    ]);
    const beats = perform(battle, me, use, { targets: ['foe2'] }, rolls());
    expect([isOn(foe, id), isOn(foe2, id), me.holding, me.spent.bonus]).toEqual([false, true, id, true]);
    expect(beats[0]).toMatchObject({ is: 'use', spell: id, uncast: true, targets: ['foe2'] });
    expect(me.used['slot:1']).toBe(slots);
    expect(battle.standing[0].turns).toBe(left);
    expect(foe2.effects.find(({ name }) => name === id)?.turns).toBe(left);
    me.spent = freshTurn();
    expect(again(battle, me, id)).toBeUndefined();
  });

  it('may be moved on the turn the one marked falls by the newer hunter’s mark alone', () => {
    const now = MARKS.map(([edition, id]) => {
      const { battle, me, foe } = marked(edition, id);
      battle.round += 1;
      me.spent = freshTurn();
      slay(battle, me, foe);
      const isAtOnce = again(battle, me, id) !== undefined;
      battle.round += 1;
      return [isAtOnce, again(battle, me, id) !== undefined];
    });
    expect(now).toEqual([
      [false, true],
      [true, true],
      [false, true],
    ]);
  });

  it.each(MARKS)('ends as it is taken off one who has not fallen, or its caster lets it go (%s %s)', (edition, id) => {
    const { battle, me, foe } = marked(edition, id);
    dropEffects(foe, ({ name }) => name === id);
    settleStanding(battle, rolls());
    expect([me.holding, battle.standing]).toEqual([undefined, []]);
    const other = marked(edition, id);
    stopHolding(other.battle, other.me);
    expect([other.battle.standing, isOn(other.foe, id)]).toEqual([[], false]);
  });

  it('is moved on by one left to itself, and by a hand', () => {
    for (const [edition, id] of MARKS) {
      const { battle, me, foe, foe2 } = marked(edition, id);
      battle.turn = 'foe';
      slay(battle, me, foe);
      battle.turn = 'me';
      battle.round += 1;
      me.spent = { ...freshTurn(), action: true };
      const plan = bestPlan(battle, me, 'bonus', 0, temperOf(me));
      expect([plan?.use?.cast?.spell.id, plan?.aim.targets]).toEqual([id, ['foe2']]);
      doByHand(battle, me, { key: keyBy(battle, me, id), targets: ['foe2'] }, rolls());
      expect(isOn(foe2, id)).toBe(true);
    }
  });

  it('adds to the attacks made with a weapon alone by the older book, and to any attack by the newer', () => {
    const dealt = MARKS.map(([edition, id]) => {
      const { battle, me, foe } = marked(edition, id);
      foe.hp = 200;
      const spell: AttackAction = { ...blow('Bolt', 'fire', 5), to: 'melee' };
      const plain = strike(battle, me, spell, foe, rolls(HIT, [6, 6]));
      const cast = strike(battle, me, spell, foe, rolls(HIT, [6, 6]), { magical: true, spell: true });
      return [plain, cast].map((beats) => dealtTo(beats, 'foe'));
    });
    expect(dealt).toEqual([
      [{ fire: 11 }, { fire: 5 }],
      [
        { fire: 5, force: 6 },
        { fire: 5, force: 6 },
      ],
      [
        { fire: 5, necrotic: 6 },
        { fire: 5, necrotic: 6 },
      ],
    ]);
  });

  it('makes its caster the better at finding the one marked, and nobody else, and no hex does', () => {
    for (const [edition, id] of MARKS) {
      const { battle, me, foe, foe2 } = marked(edition, id);
      const better = id === 'hunters-mark' ? 5 : 0;
      expect(passivePerceptionOf(battle, me, 'sight', foe)).toBe(10 + better);
      expect(passivePerceptionOf(battle, me, 'sight', foe2)).toBe(10);
      expect(passivePerceptionOf(battle, me, 'hearing', foe)).toBe(10 + better);
      expect(passivePerceptionOf(battle, foe2, 'sight', foe)).toBe(10);
      for (const one of [foe, foe2]) one.hidden = 17;
      const beats = search(battle, me, rolls([5, 20], [20, 20]));
      expect(beats[0]).toMatchObject({ is: 'search', found: better ? ['foe'] : [] });
    }
  });

  it('is of one ability its caster chooses as it casts it, which a hex keeps as it goes on', () => {
    const { battle, me, foe, foe2 } = marked('5.2.1', 'hex', 1, 'dex');
    expect([checkModeOf(battle, foe, 'dex'), checkModeOf(battle, foe, 'str')]).toEqual(['disadvantage', 'plain']);
    battle.turn = 'foe';
    slay(battle, me, foe);
    battle.turn = 'me';
    battle.round += 1;
    me.spent = freshTurn();
    expect(usesOf(battle, me, 'bonus').filter(({ standing }) => standing)).toHaveLength(1);
    perform(battle, me, again(battle, me, 'hex')!, { targets: ['foe2'] }, rolls());
    expect([checkModeOf(battle, foe2, 'dex'), checkModeOf(battle, foe2, 'str')]).toEqual(['disadvantage', 'plain']);
  });

  it('is laid by one left to itself with the ability the one cursed has to break loose by', () => {
    const waysBy = (scores: Creature['scores'], held: boolean): string | undefined => {
      const { battle, me, foe } = fight('5.2.1', { hex: 1 }, { foe: { scores } });
      if (held) foe.effects.push({ name: 'web', from: 'friend', condition: 'restrained', escape: 13 });
      me.spent = { ...freshTurn(), action: true };
      return bestPlan(battle, me, 'bonus', 0, temperOf(me))?.use?.cast?.way;
    };
    expect(waysBy([10, 16, 10, 10, 10, 10], true)).toBe('dex');
    expect(waysBy([16, 10, 10, 10, 10, 10], true)).toBe('str');
  });
});

describe.each(EDITIONS)('an expeditious retreat by %s', (edition) => {
  const ID = 'expeditious-retreat';

  it('has its caster dash as it casts it, and with a bonus action of a later turn', () => {
    const { battle, me } = fight(edition, { [ID]: 1 });
    cast(battle, me, ID, { targets: ['me'] });
    expect([feetLeft(battle, me), me.spent.bonus]).toEqual([60, true]);
    me.spent = freshTurn();
    expect(feetLeft(battle, me)).toBe(30);
    const dash = handUsesOf(battle, me).find(({ name, as, isReady }) => name === 'Dash' && as === 'bonus' && isReady)!;
    doByHand(battle, me, { key: dash.key }, rolls());
    expect([feetLeft(battle, me), me.spent.action ?? false]).toEqual([60, false]);
  });

  it('is cast by one left to itself with a long way to go to its enemy, and not with a short one', () => {
    const castFrom = (col: number): boolean => {
      const ground = openGround(60, 5);
      const battle = battleOf(
        [
          ['me', casterOf({ [ID]: 1 }), 0, 2],
          ['foe', dummy(), col, 2],
        ],
        { edition, ground }
      );
      for (const one of battle.fighters) one.stirred = true;
      const me = fighterIn(battle, 'me');
      for (let steps = 0; steps < 10; steps++) if (!takeStep(battle, me, rolls())) break;
      return me.effects.some(({ name }) => name === ID);
    };
    expect([castFrom(50), castFrom(10)]).toEqual([true, false]);
  });
});

describe('a knife of ice', () => {
  /** What one thrown out of a slot does to whom it hits, and to one beside it who fails its save. */
  function thrown(slot: number, face: readonly [number, number]) {
    const { battle, me, friend } = fight('5.2.1', { 'ice-knife': slot });
    friend.at = fighterIn(battle, 'foe').at + 1;
    const cold = Array.from({ length: slot + 1 }, () => [3, 6] as const);
    const dice = [face, ...(face === HIT ? [[6, 10] as const] : []), ...cold, ONE, ONE];
    const beats = cast(battle, me, 'ice-knife', { targets: ['foe'] }, rolls(...dice));
    return [dealtTo(beats, 'foe'), dealtTo(beats, 'friend')];
  }

  it('bursts with a die of cold more for each level of slot above its own, and pierces no deeper', () => {
    expect(thrown(1, HIT)[0]).toEqual({ piercing: 6, cold: 6 });
    const [hit, beside] = thrown(3, HIT);
    expect([hit.piercing, hit.cold, Object.keys(beside)]).toEqual([6, 12, ['cold']]);
    expect(thrown(3, ONE)[0]).toEqual({ cold: 12 });
    const { battle, me } = fight('5.2.1', { 'ice-knife': 3 });
    const knife = castOf(battle, me, 'ice-knife', 3)!.cast!;
    const alike: HitEffect = { damage: [{ dice: '1d6', type: 'piercing' }] };
    expect(scaled(me, { ...knife, spell: { ...knife.spell, hit: alike } }).hit).toEqual(alike);
  });

  it('is thrown by one left to itself at the one of two that stands by another enemy', () => {
    const battle = battleOf([
      ['me', casterOf({ 'ice-knife': 1 }, { actions: [casterOf({ 'ice-knife': 1 }).actions![0]] }), 2, 2],
      ['foe', dummy({ hp: 60 }), 8, 2],
      ['foe2', dummy({ hp: 60 }), 8, 8],
      ['foe3', dummy({ hp: 60, ac: 30 }), 8, 9],
    ]);
    for (const one of battle.fighters) one.stirred = true;
    const me = fighterIn(battle, 'me');
    expect(bestPlan(battle, me, 'action', 0, temperOf(me))?.aim.targets).toEqual(['foe2']);
  });
});

describe('dissonant whispers', () => {
  const ID = 'dissonant-whispers';

  /** Has the foe beside somebody hear them, and tells what comes of it. */
  function heard(face: readonly [number, number], change: (foe: Fighter, friend: Fighter) => void = () => {}) {
    const { battle, me, foe, friend } = fight('5.2.1', { [ID]: 1 });
    friend.at = foe.at + 1;
    change(foe, friend);
    const from = foe.at;
    const beats = cast(battle, me, ID, { targets: ['foe'] }, rolls([3, 6], [3, 6], [3, 6], face));
    return { battle, me, foe, beats, feet: Math.abs((foe.at % 20) - (from % 20)) * 5 };
  }

  it('have whoever fails go as far off as it can with its reaction, and leave its own turn as it was', () => {
    const { foe, beats, feet } = heard(ONE);
    expect([feet, foe.reacted]).toEqual([30, true]);
    expect(beats.find(({ is }) => is === 'driven')).toEqual({ is: 'driven', who: 'foe', from: 'me', name: ID });
    expect(foe.driven).toBeUndefined();
    expect(feetLeft(battleOf([]), foe)).toBe(30);
  });

  it('draw the blows of those it goes away from, unless it may keep out of their reach', () => {
    const { beats } = heard(ONE);
    expect(beats.some((beat) => beat.is === 'attack' && beat.who === 'friend' && beat.target === 'foe')).toBe(true);
  });

  it('move nobody who saves, whose reaction is spent, or who can go nowhere', () => {
    expect(heard(TWENTY).feet).toBe(0);
    expect(heard(TWENTY).foe.reacted).toBeFalsy();
    expect(heard(ONE, (foe) => (foe.reacted = true)).feet).toBe(0);
    const held = heard(ONE, (foe) => foe.effects.push({ name: 'x', from: 'me', condition: 'restrained' }));
    expect([held.feet, held.foe.reacted ?? false, held.foe.driven]).toEqual([0, false, undefined]);
  });
});

describe('sparing the dying', () => {
  /** How far off one of a level may be to be spared, as each book has it. */
  const reachBy = (edition: RulesEdition, cr: number): number[] => {
    const battle = battleOf([['me', casterOf({ 'spare-the-dying': 0 }, { cr }), 5, 5]], { edition });
    const me = fighterIn(battle, 'me');
    return [castOf(battle, me, 'spare-the-dying')!.cast!.spell.range!];
  };

  it('reaches twice as far at each level a cantrip grows at by the newer book, and by touch alone by the older', () => {
    expect([1, 4, 5, 10, 11, 16, 17, 20].flatMap((cr) => reachBy('5.2.1', cr))).toEqual([
      15, 15, 30, 30, 60, 60, 120, 120,
    ]);
    expect([1, 17].flatMap((cr) => reachBy('5.1', cr))).toEqual([5, 5]);
  });
});

describe.each(EDITIONS)('an armour of magic by %s', (edition) => {
  const ID = 'mage-armor';
  const NIMBLE: Partial<Creature> = { ac: 12, scores: [10, 14, 10, 10, 16, 10] };
  const whom = (friend: Partial<Creature>): string[] => {
    const { battle, me } = fight(edition, { [ID]: 1 }, { friend });
    const at = handReach(battle, me);
    return prospectsOf(battle, me, keyBy(battle, me, ID), at).map(({ who }) => who);
  };

  it('is for one who wears no armour, whatever that is, and not for one who wears any', () => {
    expect(whom({})).toContain('friend');
    for (const clad of [{ wears: 'leather' }, { tags: [ARMOURED] }, { magicOn: ['armour'] }] as Partial<Creature>[]) {
      expect(whom(clad)).not.toContain('friend');
    }
    const { battle, me, friend } = fight(edition, { [ID]: 1 }, { friend: { tags: [ARMOURED] } });
    cast(battle, me, ID, { targets: ['friend'] });
    expect(friend.effects).toEqual([]);
  });

  it('is a base that a shield and what else is worn come on top of, and no more than a better one of its own', () => {
    const classOf = (friend: Creature): number => {
      const { battle, me, friend: one } = fight(edition, { [ID]: 1 }, { friend });
      cast(battle, me, ID, { targets: ['friend'] });
      return armourOf(one);
    };
    const bare = dummy(NIMBLE);
    expect(classOf(bare)).toBe(15);
    expect(classOf({ ...bare, ac: 14, tags: ['shield'] })).toBe(17);
    const cloaked = withGear(bare, ['cloak-of-protection', 'ring-of-protection'], edition);
    expect([cloaked.ac, classOf(cloaked)]).toEqual([14, 17]);
    expect(classOf({ ...bare, ac: 18 })).toBe(18);
  });

  it('ends as the one it is on puts on armour', () => {
    const { battle, me, friend } = fight(edition, { [ID]: 1 }, { friend: NIMBLE });
    cast(battle, me, ID, { targets: ['friend'] });
    expect(settleStanding(battle, rolls())).toEqual([]);
    expect(armourOf(friend)).toBe(15);
    friend.creature = { ...friend.creature, ac: 14, wears: 'studded-leather' };
    expect(settleStanding(battle, rolls())).toContainEqual({ is: 'fade', who: 'me', spell: ID });
    expect([friend.effects, armourOf(friend)]).toEqual([[], 14]);
  });

  it('is cast by one left to itself on whom it does the most for, and on nobody it does nothing for', () => {
    const castOn = (friend: Partial<Creature>): string[] | undefined => {
      const { battle, me } = fight(edition, { [ID]: 1 }, { me: { ac: 18, ...NIMBLE, tags: [ARMOURED] }, friend });
      const plan = bestPlan(battle, me, 'action', 0, temperOf(me));
      return plan?.use?.cast?.spell.id === ID ? plan.aim.targets : undefined;
    };
    expect(castOn({ ac: 10, scores: [10, 18, 10, 10, 10, 10] })).toEqual(['friend']);
    expect(castOn({ ac: 17, scores: [10, 18, 10, 10, 10, 10] })).toBeUndefined();
  });
});

describe.each(EDITIONS)('a blur by %s', (edition) => {
  /** How a foe of some senses strikes at one blurred, or at one of whom something else is foreseen. */
  function struckBy(foe: Partial<Creature>, id = 'blur', slot = 2, change: (foe: Fighter) => void = () => {}) {
    const { battle, me, foe: enemy } = fight(edition, { [id]: slot }, { foe });
    enemy.at = me.at + 1;
    grant(battle, me, battle.spellOf(id)!.gives!, { name: id, by: 'me', turns: 10 }, rolls());
    change(enemy);
    return modeOfBlow(battle, enemy, me, { far: false, long: false });
  }

  it('makes one the harder to hit but for whoever perceives it with blindsight or truesight', () => {
    expect(struckBy({})).toBe('disadvantage');
    expect(struckBy({ senses: { darkvision: 60 } })).toBe('disadvantage');
    expect(struckBy({ senses: { blindsight: 10 } })).toBe('plain');
    expect(struckBy({ senses: { truesight: 60 } })).toBe('plain');
    expect(struckBy({ senses: { truesight: 60 } }, 'foresight', 9)).toBe('disadvantage');
  });

  it('is seen through no further than those senses go, and by no eyes that see nothing', () => {
    const farther = (one: Fighter): void => {
      one.at += 3;
    };
    expect(struckBy({ senses: { blindsight: 10 } }, 'blur', 2, farther)).toBe('disadvantage');
    const { battle, me, foe } = fight(edition, {}, { foe: { senses: { truesight: 60 } } });
    foe.effects.push({ name: 'x', from: 'me', condition: 'blinded' });
    expect(seesPastIllusions(battle, foe, me)).toBe(false);
  });
});

describe('the hit points a spell lends', () => {
  it('are gone as it ends by the older book, and stay by the newer', () => {
    const left = EDITIONS.map((edition) => {
      const { battle, me, friend } = fight(edition, { heroism: 1 });
      cast(battle, me, 'heroism', { targets: ['friend'] });
      beginTurn(battle, friend, rolls());
      const lent = friend.tempHp;
      stopHolding(battle, me);
      return [lent, friend.tempHp];
    });
    expect(left).toEqual([
      [3, 0],
      [3, 3],
    ]);
  });

  it('are gone but for what another gave in their place', () => {
    const { battle, me, friend } = fight('5.1', { heroism: 1 });
    cast(battle, me, 'heroism', { targets: ['friend'] });
    beginTurn(battle, friend, rolls());
    shield(battle, friend, 9, { name: 'x' });
    friend.tempHp = 2;
    stopHolding(battle, me);
    expect(friend.tempHp).toBe(2);
  });

  it('are those of a false life as well', () => {
    const { battle, me } = fight('5.1', { 'false-life': 1 });
    cast(battle, me, 'false-life', { targets: ['me'] }, rolls([4, 4]));
    expect(me.tempHp).toBe(8);
    dropEffects(me, ({ name }) => name === 'false-life');
    expect(me.tempHp).toBe(0);
    const { battle: newer, me: one } = fight('5.2.1', { 'false-life': 1 });
    cast(newer, one, 'false-life', { targets: ['me'] }, rolls([4, 4], [4, 4]));
    expect([one.tempHp, one.effects.filter(({ shielded }) => shielded !== undefined)]).toEqual([12, []]);
  });
});

describe('a favor of the divine', () => {
  const MACE: AttackAction = { ...blow('Mace', 'bludgeoning', 5), plus: 3 };
  const FIST: AttackAction = { ...blow('Unarmed Strike', 'bludgeoning', 1), plus: 3 };

  it('is on any weapon attack by the older book, and by the newer on those with a weapon alone', () => {
    const dealt = EDITIONS.map((edition) => {
      const spells = { 'divine-favor': 1 };
      const { battle, me, foe } = fight(edition, spells, {
        me: { actions: [casterOf(spells).actions![0], MACE, FIST] },
      });
      cast(battle, me, 'divine-favor', { targets: ['me'] });
      return ['Mace', 'Unarmed Strike'].map((name) => dealtTo(strikeBy(battle, me, foe, name, HIT, [3, 4]), 'foe'));
    });
    expect(dealt).toEqual([
      [
        { bludgeoning: 5, radiant: 3 },
        { bludgeoning: 1, radiant: 3 },
      ],
      [{ bludgeoning: 5, radiant: 3 }, { bludgeoning: 1 }],
    ]);
  });
});

describe('a true strike by the newer book', () => {
  const SPEAR: AttackAction = { ...blow('Spear', 'piercing', 4), plus: 0, bonus: 2 };
  const AXE: AttackAction = { ...blow('Battleaxe', 'slashing', 6), plus: 0, bonus: 2 };
  const armed = { cr: 1, actions: [casterOf({ 'true-strike': 0 }).actions![0], SPEAR, AXE] };

  /** Has one strike truly at a foe beside it by a way, picking in turn what it is asked. */
  function struck(way: string, picks: readonly string[], imbued = false) {
    return askedThrough(
      () => {
        const { battle, me, foe } = fight('5.2.1', { 'true-strike': 0 }, { me: armed });
        foe.at = me.at + 1;
        if (imbued) me.effects.push({ name: 'x', from: 'me', boon: { arms: { weapon: 'Spear', toHarm: 2 } } });
        return battle;
      },
      (now, draw) => {
        const me = fighterIn(now, 'me');
        return perform(now, me, castOf(now, me, 'true-strike', 0, way)!, { targets: ['foe'] }, draw);
      },
      rolls(HIT),
      picks
    );
  }

  it('is struck with the weapon its caster picks, by its own ability and in either kind', () => {
    const { done, asked } = struck('weapon', ['Spear']);
    expect(asked[0].about).toMatchObject({ is: 'wields', who: 'me', name: 'true-strike' });
    expect(asked[0].options.map(({ id }) => id)).toEqual(['Battleaxe', 'Spear']);
    expect(dealtTo(done, 'foe')).toEqual({ piercing: 7 });
    expect(dealtTo(struck('radiant', ['Spear']).done, 'foe')).toEqual({ radiant: 7 });
    expect(dealtTo(struck('weapon', []).done, 'foe')).toEqual({ slashing: 9 });
  });

  it('is struck with what is on that weapon as well', () => {
    expect(dealtTo(struck('weapon', ['Spear'], true).done, 'foe')).toEqual({ piercing: 9 });
  });
});

describe('a shillelagh', () => {
  const hit = { damage: [{ dice: '1d6', type: 'bludgeoning' as const }] };
  const STAFF: AttackAction = { ...blow('Quarterstaff', 'bludgeoning', 4), plus: 0, bonus: 2, hit };

  /** Has one who made its staff into one strike with it, picking the kind of harm it deals. */
  function struck(edition: RulesEdition, picks: readonly string[], foe: Partial<Creature> = {}) {
    return askedThrough(
      () => {
        const { battle, me } = fight(
          edition,
          { shillelagh: 0 },
          { me: { actions: [casterOf({ shillelagh: 0 }).actions![0], STAFF] }, foe }
        );
        cast(battle, me, 'shillelagh', { targets: ['me'] });
        return battle;
      },
      (now, draw) =>
        strike(now, fighterIn(now, 'me'), blowOf(fighterIn(now, 'me'), 'Quarterstaff'), fighterIn(now, 'foe'), draw),
      rolls(HIT, [5, 8]),
      picks
    );
  }

  it('deals force or its own kind of harm as its caster chooses by the newer book, and its own by the older', () => {
    const { done, asked } = struck('5.2.1', ['force']);
    expect(asked[0].about).toMatchObject({ is: 'ways', who: 'me', at: 'foe' });
    expect(asked[0].options.map(({ id }) => id).sort()).toEqual(['bludgeoning', 'force']);
    expect(dealtTo(done, 'foe')).toEqual({ force: 8 });
    expect(dealtTo(struck('5.2.1', ['bludgeoning']).done, 'foe')).toEqual({ bludgeoning: 8 });
    const older = struck('5.1', []);
    expect([older.asked, dealtTo(older.done, 'foe')]).toEqual([[], { bludgeoning: 8 }]);
  });

  it('deals what its target takes worst where its caster is not asked', () => {
    expect(dealtTo(struck('5.2.1', [], { resists: ['force'] }).done, 'foe')).toEqual({ bludgeoning: 8 });
    expect(dealtTo(struck('5.2.1', [], { resists: ['bludgeoning'] }).done, 'foe')).toEqual({ force: 8 });
  });
});

describe('an orb and a burst of a kind chosen', () => {
  const KINDS = ['acid', 'cold', 'fire', 'lightning', 'poison', 'thunder'];

  it('are cast in one way for each kind of harm there is', () => {
    for (const [id, slot, kinds] of [
      ['chromatic-orb', 1, KINDS],
      ['sorcerous-burst', 0, [...KINDS.slice(0, 5), 'psychic', 'thunder']],
    ] as const) {
      const { battle, me } = fight('5.2.1', { [id]: slot });
      const ways = handUsesOf(battle, me).filter((use) => use.name === id && (use.slot ?? 0) === slot);
      expect(ways.map(({ way }) => way)).toEqual(kinds);
      for (const way of ['cold', 'thunder']) {
        const { battle: now, me: one } = fight('5.2.1', { [id]: slot });
        const beats = perform(now, one, castOf(now, one, id, slot, way)!, { targets: ['foe'] }, rolls(HIT));
        expect(Object.keys(dealtTo(beats, 'foe'))).toEqual([way]);
      }
    }
  });

  it('are of the kind their target takes worst where the caster is left to itself', () => {
    for (const [id, slot] of [
      ['chromatic-orb', 1],
      ['sorcerous-burst', 0],
    ] as const) {
      const others = KINDS.filter((kind) => kind !== 'cold') as DamageKind[];
      const { battle, me } = fight('5.2.1', { [id]: slot }, { foe: { resists: [...others, 'psychic'] } });
      expect(bestPlan(battle, me, 'action', 0, temperOf(me))?.use?.cast?.way).toBe('cold');
    }
  });

  it('has the orb of one left to itself leap on to nobody it is not to', () => {
    const faces = [HIT, [4, 8], [4, 8], [2, 8], HIT, [1, 8], [2, 8], [3, 8]] as const;
    const leapt = ['foe2', 'foe3'].map((aimed) => {
      const battle = battleOf([
        ['me', casterOf({ 'chromatic-orb': 1 }), 2, 2],
        ['foe', dummy({ hp: 90 }), 8, 2],
        ['foe2', dummy({ hp: 90 }), 9, 2],
        ['foe3', dummy({ hp: 90 }), 18, 2],
      ]);
      const me = fighterIn(battle, 'me');
      const orb = castOf(battle, me, 'chromatic-orb', 1, 'fire')!;
      const beats = perform(battle, me, orb, { targets: ['foe', aimed] }, rolls(...faces));
      return beats.flatMap((beat) => (beat.is === 'leap' ? [beat.who] : []));
    });
    expect(leapt).toEqual([['foe2'], []]);
  });

  it('has the orb leap on to whom its caster picks, or to nobody', () => {
    const ALIKE = [HIT, [4, 8], [4, 8], [2, 8], HIT, [1, 8], [2, 8], [3, 8]] as const;
    const leapt = (picks: readonly string[]) =>
      askedThrough(
        () => {
          const battle = battleOf([
            ['me', casterOf({ 'chromatic-orb': 1 }), 2, 2],
            ['foe', dummy({ hp: 90 }), 8, 2],
            ['foe2', dummy({ hp: 90 }), 9, 2],
            ['foe3', dummy({ hp: 90 }), 10, 2],
            ['foe4', dummy({ hp: 90 }), 18, 2],
          ]);
          for (const one of battle.fighters) one.stirred = true;
          return battle;
        },
        (now, draw) => {
          const me = fighterIn(now, 'me');
          return perform(now, me, castOf(now, me, 'chromatic-orb', 1, 'fire')!, { targets: ['foe', 'foe2'] }, draw);
        },
        rolls(...ALIKE),
        picks
      );
    const { done, asked } = leapt(['foe3']);
    expect(asked).toHaveLength(1);
    expect(asked[0].about).toMatchObject({ is: 'leaps', who: 'me', at: 'foe', name: 'chromatic-orb' });
    expect(asked[0].options.map(({ who }) => who)).toEqual(['foe2', 'foe3']);
    expect(done.filter(({ is }) => is === 'leap')).toEqual([
      { is: 'leap', who: 'foe3', from: 'foe', name: 'chromatic-orb' },
    ]);
    expect(leapt([]).done.some(({ is }) => is === 'leap')).toBe(false);
  });
});

describe.each(EDITIONS)('roots and grease on the ground by %s', (edition) => {
  const MIDDLE = 5 * 20 + 7;

  it('keep hold of one no longer than the roots are there', () => {
    const { battle, me, foe } = fight(edition, { entangle: 1 });
    cast(battle, me, 'entangle', { at: foe.at }, rolls(ONE, ONE, ONE, ONE));
    expect(foe.effects.map(({ condition }) => condition)).toContain('restrained');
    stopHolding(battle, me);
    settleStanding(battle, rolls());
    expect([foe.effects, battle.standing]).toEqual([[], []]);
  });

  it('are nothing to one in the air over them as they appear', () => {
    const caughtBy = (id: string, foe: Partial<Creature>, change: (foe: Fighter) => void = () => {}): number => {
      const { battle, me, foe: one } = fight(edition, { [id]: 1 }, { foe });
      change(one);
      const beats = cast(battle, me, id, { at: MIDDLE }, rolls(ONE, ONE, ONE, ONE));
      return beats.filter((beat) => beat.is === 'save' && beat.who === 'foe').length;
    };
    for (const id of ['entangle', 'grease']) {
      expect(caughtBy(id, {})).toBe(1);
      const aloft = (one: Fighter): void => {
        one.up = 10;
      };
      expect(caughtBy(id, { speed: { walk: 0, fly: 60 } }, aloft)).toBe(0);
    }
  });

  it('take hold of their caster in the middle of the roots by the older book alone', () => {
    const { battle, me } = fight(edition, { entangle: 1 });
    const beats = cast(battle, me, 'entangle', { at: me.at }, rolls(ONE, ONE, ONE, ONE));
    const saves = beats.flatMap((beat) => (beat.is === 'save' ? [beat.who] : []));
    expect(saves.includes('me')).toBe(edition === '5.1');
    expect(saves).toContain('friend');
  });
});

describe.each(EDITIONS)('rays and darts by %s', (edition) => {
  /** A caster with two foes in reach of its spells. */
  function field(id: string, slot: number, me: Partial<Creature> = {}, foes: readonly Partial<Creature>[] = [{}, {}]) {
    const battle = battleOf(
      [
        ['me', casterOf({ [id]: slot }, me), 2, 2],
        ...foes.map((foe, nth) => [`foe${nth || ''}`, dummy({ hp: 90, ac: 12, ...foe }), 8, 2 + nth * 2] as const),
      ],
      { edition }
    );
    for (const one of battle.fighters) one.stirred = true;
    return { battle, me: fighterIn(battle, 'me') };
  }

  const shotsOf = (beats: readonly Beat[]): string[] =>
    beats.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : beat.is === 'hurt' ? [beat.who] : []));

  it('go at those named as often as they are named, in that order', () => {
    const { battle, me } = field('scorching-ray', 3);
    const key = keyBy(battle, me, 'scorching-ray');
    const beats = doByHand(battle, me, { key, targets: ['foe1', 'foe1', 'foe1', 'foe'] }, rolls())!;
    expect(beats.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []))).toEqual([
      'foe1',
      'foe1',
      'foe1',
      'foe',
    ]);
    expect(beats.find(({ is }) => is === 'use')).toMatchObject({ targets: ['foe1', 'foe'] });
  });

  it('are as many darts at one as it is named, and all of them where it is named alone', () => {
    const hurt = (targets: string[]): Record<string, number>[] => {
      const { battle, me } = field('magic-missile', 2);
      const beats = doByHand(battle, me, { key: keyBy(battle, me, 'magic-missile'), targets }, rolls())!;
      return ['foe', 'foe1'].map((id) => dealtTo(beats, id));
    };
    const each = 4;
    expect(hurt(['foe', 'foe', 'foe', 'foe1'])).toEqual([{ force: 3 * each }, { force: each }]);
    expect(hurt(['foe'])).toEqual([{ force: 4 * each }, {}]);
    expect(hurt(['foe', 'foe1'])).toEqual([{ force: 2 * each }, { force: 2 * each }]);
  });

  it('may be shared out as one has them, more of them with a higher slot or level, and no more', () => {
    const told = (id: string, slot: number, me: Partial<Creature> = {}) => {
      const { battle, me: one } = field(id, slot, me);
      const found = handUsesOf(battle, one).find(({ name, isReady }) => name === id && isReady)!;
      return [found.most, found.shots];
    };
    expect([told('scorching-ray', 2), told('scorching-ray', 4)]).toEqual([
      [3, 3],
      [5, 5],
    ]);
    expect(told('magic-missile', 3)).toEqual([5, 5]);
    expect([told('eldritch-blast', 0), told('eldritch-blast', 0, { cr: 5 })]).toEqual([
      [1, undefined],
      [2, 2],
    ]);
    const { battle, me } = field('magic-missile', 1);
    const targets = ['foe', 'foe', 'foe', 'foe1'];
    expect(doByHand(battle, me, { key: keyBy(battle, me, 'magic-missile'), targets }, rolls())).toBeNull();
  });

  it('go on to another they were aimed at once the first is slain', () => {
    const { battle, me } = field('scorching-ray', 2, {}, [{ hp: 1 }, {}]);
    const use = castOf(battle, me, 'scorching-ray', 2)!;
    const beats = perform(battle, me, use, { targets: ['foe', 'foe', 'foe1'] }, rolls(HIT, [3, 6], [3, 6]));
    expect(beats.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []))).toEqual(['foe', 'foe1', 'foe1']);
  });

  it('are shared out by one left to itself so that no more go at one than it takes', () => {
    const plan = (id: string, slot: number, foes: readonly Partial<Creature>[]): Record<string, number> => {
      const [casting] = casterOf({ [id]: slot }).actions!;
      const { battle, me } = field(id, slot, { actions: [{ ...casting, slots: { [slot]: 1 } } as SpellsAction] }, foes);
      const targets = bestPlan(battle, me, 'action', 0, temperOf(me))?.aim.targets ?? [];
      return Object.fromEntries(targets.map((who) => [who, targets.filter((one) => one === who).length]));
    };
    expect(plan('magic-missile', 1, [{ hp: 7 }, { hp: 3 }])).toEqual({ foe: 2, foe1: 1 });
    expect(plan('magic-missile', 1, [{ hp: 60 }, { hp: 60 }])).toEqual({ foe: 1 });
    expect(
      plan('scorching-ray', 2, [
        { hp: 6, ac: 1 },
        { hp: 90, ac: 1 },
      ])
    ).toEqual({ foe: 1, foe1: 2 });
  });

  it('go all at the one they are aimed at alone', () => {
    const { battle, me } = field('scorching-ray', 2);
    const beats = perform(battle, me, castOf(battle, me, 'scorching-ray', 2)!, { targets: ['foe1'] }, rolls());
    expect(shotsOf(beats).filter((who) => who !== 'foe1')).toEqual([]);
    expect(beats.filter(({ is }) => is === 'attack')).toHaveLength(3);
  });
});
