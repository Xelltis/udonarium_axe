import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { conditionsOf } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import type { Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { doPlain, mayStand } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const ROUSE = 'action/plain/rouse';
type Face = [face: number, sides: number];
const FAILS: Face = [1, 20];
const MAKES: Face = [20, 20];

/** A caster of the spells named, each from the level of slot told. */
function caster(spells: Readonly<Record<string, number>>): Creature {
  const casting: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'cha',
    dc: 13,
    bonus: 5,
    spells: Object.entries(spells).map(([spell, slot]) => ({ spell, slot })),
    slots: { 1: 4, 2: 3, 3: 3, 6: 2 },
  };
  return dummy({ actions: [casting], hp: 200, scores: [10, 10, 10, 10, 10, 16] });
}

/** A caster with two foes six cells off, one beside the other, and a friend of its own by it. */
function fight(edition: RulesEdition, spells: Readonly<Record<string, number>>, theirs: Partial<Creature> = {}) {
  const battle = battleOf(
    [
      ['me', caster(spells), 4, 10],
      ['friend', dummy({ hp: 200 }), 4, 11],
      ['foe', dummy({ hp: 200, ...theirs }), 10, 10],
      ['foe2', dummy({ hp: 200 }), 11, 10],
    ],
    { edition }
  );
  const [me, friend, foe, other] = ['me', 'friend', 'foe', 'foe2'].map((id) => fighterIn(battle, id));
  return { battle, me, friend, foe, other };
}

/** Has one begin a turn and do one thing with it. */
function does(battle: Battle, who: Fighter, key: string, targets: string[], ...faces: Face[]): Beat[] | null {
  battle.turn = who.id;
  beginTurn(battle, who, rolls());
  return doByHand(battle, who, { key, targets }, rolls(...faces));
}

const usesNamed = (battle: Battle, who: Fighter, name: string) =>
  handUsesOf(battle, who).filter((use) => use.name === name);

describe('shaking another out of a spell', () => {
  it.each(EDITIONS)('wakes one beside it that a spell put to sleep, for an action and no check (%s)', (edition) => {
    const { battle, me, foe, other } = fight(edition, { eyebite: 6 });
    does(battle, me, 'action/spell/eyebite/6/asleep', ['foe'], FAILS);
    expect(conditionsOf(foe)).toContain('unconscious');
    battle.turn = other.id;
    beginTurn(battle, other, rolls());
    expect(usesNamed(battle, other, 'Rouse')).toEqual([
      expect.objectContaining({ key: ROUSE, sort: 'plain', asks: 'ally', isReady: true }),
    ]);
    const beats = doByHand(battle, other, { key: ROUSE, targets: ['foe'] }, rolls())!;
    expect(beats[0]).toMatchObject({ is: 'use', who: 'foe2', name: 'Rouse', targets: ['foe'] });
    expect(beats.some(({ is }) => is === 'save')).toBe(false);
    expect([conditionsOf(foe), other.spent.action]).toEqual([['prone'], true]);
    beginTurn(battle, foe, rolls());
    expect(mayStand(battle, foe)).toBe(true);
  });

  it.each(EDITIONS)('is done to nobody out of reach, nor to one there is nothing to shake out of (%s)', (edition) => {
    const { battle, me, foe, other } = fight(edition, { eyebite: 6 });
    battle.turn = other.id;
    beginTurn(battle, other, rolls());
    expect(usesNamed(battle, other, 'Rouse')).toEqual([]);
    does(battle, me, 'action/spell/eyebite/6/asleep', ['foe'], FAILS);
    other.at = at(12, 10);
    battle.turn = other.id;
    beginTurn(battle, other, rolls());
    doPlain(battle, other, 'rouse', 'action', rolls(), 'foe');
    expect(conditionsOf(foe)).toContain('unconscious');
  });

  it.each(EDITIONS)('brings one round from a pattern of colours, all of what it did gone at once (%s)', (edition) => {
    const { battle, me, foe, other } = fight(edition, { 'hypnotic-pattern': 3 });
    battle.turn = me.id;
    beginTurn(battle, me, rolls());
    doByHand(battle, me, { key: 'action/spell/hypnotic-pattern/3', at: at(10, 10) }, rolls(FAILS, MAKES));
    expect(conditionsOf(foe).sort()).toEqual(['charmed', 'incapacitated']);
    expect(conditionsOf(other)).toEqual([]);
    does(battle, other, ROUSE, ['foe']);
    expect(foe.effects).toEqual([]);
  });

  it('shows its colours only to one that sees where it stands', () => {
    const takes = (theirs: Partial<Creature>): boolean => {
      const { battle, me, foe } = fight('5.2.1', { 'hypnotic-pattern': 3 }, theirs);
      battle.turn = me.id;
      beginTurn(battle, me, rolls());
      doByHand(battle, me, { key: 'action/spell/hypnotic-pattern/3', at: at(10, 10) }, rolls(FAILS, FAILS));
      return conditionsOf(foe).includes('charmed');
    };
    expect(takes({})).toBe(true);
    expect(takes({ conditionImmune: ['blinded'], senses: { blindsight: 60 } })).toBe(false);
  });

  it.each(EDITIONS)(
    'is what one choosing for itself does for a friend asleep beside it, with no foe near (%s)',
    (edition) => {
      const { battle, me, other, foe } = fight(edition, { eyebite: 6 });
      does(battle, me, 'action/spell/eyebite/6/asleep', ['foe'], FAILS);
      battle.turn = other.id;
      beginTurn(battle, other, rolls());
      const beats: Beat[] = [];
      for (let step = takeStep(battle, other, rolls()); step; step = takeStep(battle, other, rolls()))
        beats.push(...step);
      expect(beats.filter((beat) => beat.is === 'use').map(({ name }) => name)).toContain('Rouse');
      expect(conditionsOf(foe)).toEqual(['prone']);
    }
  );
});

describe('the eyes of one with the eyebite', () => {
  const AGAIN = 'action/standing/eyebite';

  it.each(EDITIONS)('turn on another each turn, in any of three ways, for no slot (%s)', (edition) => {
    const { battle, me, foe, other } = fight(edition, { eyebite: 6 });
    does(battle, me, 'action/spell/eyebite/6/asleep', ['foe'], FAILS);
    endTurn(battle, me, rolls());
    battle.turn = me.id;
    beginTurn(battle, me, rolls());
    expect(handUsesOf(battle, me).flatMap(({ key }) => (key.startsWith(AGAIN) ? [key] : []))).toEqual([
      `${AGAIN}/asleep`,
      `${AGAIN}/panicked`,
      `${AGAIN}/sickened`,
    ]);
    const used = { ...me.used };
    doByHand(battle, me, { key: `${AGAIN}/panicked`, targets: ['foe2'] }, rolls(FAILS));
    expect([conditionsOf(foe).includes('unconscious'), conditionsOf(other)]).toEqual([true, ['frightened']]);
    expect(me.used).toEqual(used);
  });

  it.each(EDITIONS)('take no hold again of one that saved against them, till they are cast anew (%s)', (edition) => {
    const { battle, me, foe } = fight(edition, { eyebite: 6 });
    does(battle, me, 'action/spell/eyebite/6/asleep', ['foe'], MAKES);
    endTurn(battle, me, rolls());
    battle.turn = me.id;
    beginTurn(battle, me, rolls());
    expect(doByHand(battle, me, { key: `${AGAIN}/asleep`, targets: ['foe'] }, rolls(FAILS))).toBeNull();
    expect([me.spent.action ?? false, conditionsOf(foe)]).toEqual([false, []]);
    does(battle, me, 'action/spell/eyebite/6/asleep', ['foe'], FAILS);
    expect(conditionsOf(foe)).toContain('unconscious');
  });

  it.each(EDITIONS)('are no rule for what else comes again, which may be turned on one that saved (%s)', (edition) => {
    const { battle, me, foe } = fight(edition, { telekinesis: 6 });
    does(battle, me, 'action/spell/telekinesis/6/creature', ['foe'], ...(edition === '5.1' ? [FAILS, MAKES] : [MAKES]));
    expect(conditionsOf(foe)).toEqual([]);
    endTurn(battle, me, rolls());
    const again = does(battle, me, 'action/standing/telekinesis/creature', ['foe'], MAKES, FAILS);
    expect(again).not.toBeNull();
  });

  it.each(EDITIONS)('leave one in a panic off as it is sixty feet away and sees the caster no more (%s)', (edition) => {
    const { battle, me, foe, other } = fight(edition, { eyebite: 6 });
    does(battle, me, 'action/spell/eyebite/6/panicked', ['foe'], FAILS);
    const panicked = (): boolean => conditionsOf(foe).includes('frightened');
    const goTo = (col: number): void => void walk(battle, foe, [foe.at, at(col, 10)], 100, rolls());
    other.at = at(0, 0);
    const wall = (kind: number): void => {
      battle.ground = openGround(COLS, 20);
      for (let row = 0; row < 20; row++) battle.ground.cells[at(8, row)] = kind;
    };
    goTo(11);
    wall(GROUND.solid | GROUND.opaque);
    goTo(15);
    expect(panicked()).toBe(true);
    wall(0);
    goTo(16);
    expect(panicked()).toBe(true);
    foe.at = at(15, 10);
    wall(GROUND.solid | GROUND.opaque);
    goTo(16);
    expect(panicked()).toBe(false);
  });
});

describe('a fit of laughter a spell lays on one', () => {
  const isLaughing = (one: Fighter): boolean => conditionsOf(one).includes('incapacitated');

  it.each(EDITIONS)('has it down and not getting up while it lasts, but once it is over (%s)', (edition) => {
    const { battle, me, foe } = fight(edition, { 'hideous-laughter': 1 });
    does(battle, me, 'action/spell/hideous-laughter/1', ['foe'], FAILS);
    battle.turn = foe.id;
    beginTurn(battle, foe, rolls());
    expect([conditionsOf(foe).sort(), mayStand(battle, foe)]).toEqual([['incapacitated', 'prone'], false]);
    endTurn(battle, foe, rolls(MAKES));
    expect(conditionsOf(foe)).toEqual([]);
  });

  it.each(EDITIONS)('is saved against again as it is hurt, with advantage (%s)', (edition) => {
    const { battle, me, foe } = fight(edition, { 'hideous-laughter': 1 });
    does(battle, me, 'action/spell/hideous-laughter/1', ['foe'], FAILS);
    const strike = (...faces: Face[]): Beat[] =>
      hurt(battle, foe, [{ amount: 1, type: 'fire' }], { by: 'friend', name: 'Club' }, rolls(...faces));
    const beats = strike([1, 20], [2, 20]);
    expect(beats.find((beat) => beat.is === 'save')).toMatchObject({ ability: 'wis', roll: { mode: 'advantage' } });
    expect(isLaughing(foe)).toBe(true);
    strike([1, 20], [20, 20]);
    expect(foe.effects).toEqual([]);
  });
});

describe('a charm that lasts till its caster does harm', () => {
  /** One charmed, and what then becomes of it. */
  function charmed(edition: RulesEdition) {
    const found = fight(edition, { 'charm-person': 1 });
    does(found.battle, found.me, 'action/spell/charm-person/1', ['foe'], FAILS, FAILS);
    expect(conditionsOf(found.foe)).toEqual(['charmed']);
    return found;
  }
  const isCharmed = (one: Fighter): boolean => conditionsOf(one).includes('charmed');

  it.each(EDITIONS)(
    'is left be by the harm its own side does it, and ended by that of the caster and its side (%s)',
    (edition) => {
      const { battle, foe } = charmed(edition);
      hurt(battle, foe, [{ amount: 1, type: 'fire' }], { by: 'foe2', name: 'Club' }, rolls());
      expect(isCharmed(foe)).toBe(true);
      hurt(battle, foe, [{ amount: 1, type: 'fire' }], { by: 'friend', name: 'Club' }, rolls());
      expect(isCharmed(foe)).toBe(false);
    }
  );

  it.each([
    ['5.1', false],
    ['5.2.1', true],
  ] as const)('is ended by a save of that side that it makes by the older rules alone (%s)', (edition, stays) => {
    const { battle, friend, foe } = charmed(edition);
    friend.creature = { ...friend.creature, actions: caster({ 'sacred-flame': 0 }).actions };
    expect(does(battle, friend, 'action/spell/sacred-flame/0', ['foe'], [1, 8], MAKES)).not.toBeNull();
    expect([foe.hp, isCharmed(foe)]).toEqual([200, stays]);
  });

  it.each([
    ['5.1', false],
    ['5.2.1', true],
  ] as const)('is ended by a blow of that side that misses by the older rules alone (%s)', (edition, stays) => {
    const { battle, friend, foe } = charmed(edition);
    friend.at = at(9, 10);
    does(battle, friend, 'action/blow/Club', ['foe'], [2, 20]);
    expect([foe.hp, isCharmed(foe)]).toEqual([200, stays]);
  });
});
